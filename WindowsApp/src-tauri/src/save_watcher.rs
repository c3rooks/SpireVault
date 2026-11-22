// save_watcher.rs
// ─────────────────────────────────────────────────────────────────────────────
// Watches the STS2 save folder, and every folder inside it, with the `notify`
// crate (ReadDirectoryChangesW on Windows, FSEvents on macOS).
//
// The game writes the run's file and then rewrites the live save a moment
// later, so changes are gathered until the folder has been quiet for
// `QUIET_MS` and reported together: the last write is never dropped.
// ─────────────────────────────────────────────────────────────────────────────

use crate::save_folder::{is_live_save, is_run_file};
use notify::{recommended_watcher, Event, EventKind, RecursiveMode, Watcher};
use std::{
    path::{Path, PathBuf},
    sync::mpsc::{self, RecvTimeoutError},
    thread,
    time::Duration,
};

/// How long the folder must be quiet before a change is reported. Matches
/// the macOS `STS2LiveSaveWatcher` 500 ms debounce.
const QUIET_MS: u64 = 500;

/// What changed since the last report.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct SaveChange {
    /// A finished run's file appeared, changed or went away.
    pub runs: bool,
    /// The live save changed.
    pub live: bool,
}

impl SaveChange {
    fn any(self) -> bool {
        self.runs || self.live
    }

    fn merge(self, other: SaveChange) -> SaveChange {
        SaveChange {
            runs: self.runs || other.runs,
            live: self.live || other.live,
        }
    }
}

/// Which kinds of save the paths of one file-system event touch.
pub fn classify(paths: &[PathBuf]) -> SaveChange {
    paths
        .iter()
        .fold(SaveChange::default(), |change, path| SaveChange {
            runs: change.runs || is_run_file(path),
            live: change.live || is_live_save(path),
        })
}

pub struct SaveWatcher {
    _watcher: Box<dyn Watcher + Send>,
}

impl SaveWatcher {
    /// Start watching `folder` and everything in it. `on_change` runs on a
    /// background thread once the folder has been quiet for `QUIET_MS`.
    /// Drop the returned `SaveWatcher` to stop.
    pub fn start<F>(folder: &Path, on_change: F) -> Result<Self, notify::Error>
    where
        F: Fn(SaveChange) + Send + 'static,
    {
        let (sender, receiver) = mpsc::channel::<SaveChange>();

        let mut watcher = recommended_watcher(move |result: notify::Result<Event>| {
            let Ok(event) = result else { return };
            let relevant = matches!(
                event.kind,
                EventKind::Modify(_) | EventKind::Create(_) | EventKind::Remove(_)
            );
            let change = classify(&event.paths);
            if relevant && change.any() {
                // The receiver only goes away with this watcher.
                let _ = sender.send(change);
            }
        })?;
        watcher.watch(folder, RecursiveMode::Recursive)?;

        thread::spawn(move || report_when_quiet(&receiver, &on_change));

        Ok(SaveWatcher {
            _watcher: Box::new(watcher),
        })
    }
}

/// Waits for a change, gathers the ones that follow until `QUIET_MS` pass
/// without one, then reports them. Ends when the watcher is dropped.
fn report_when_quiet(receiver: &mpsc::Receiver<SaveChange>, on_change: &dyn Fn(SaveChange)) {
    while let Ok(first) = receiver.recv() {
        let mut gathered = first;
        loop {
            match receiver.recv_timeout(Duration::from_millis(QUIET_MS)) {
                Ok(next) => gathered = gathered.merge(next),
                Err(RecvTimeoutError::Timeout) => break,
                Err(RecvTimeoutError::Disconnected) => return,
            }
        }
        on_change(gathered);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    #[test]
    fn tells_runs_from_the_live_save_and_ignores_other_files() {
        let run = PathBuf::from("steam/1/profile1/saves/history/1795000000.run");
        let live = PathBuf::from("steam/1/profile1/saves/current_run.save");
        let backup = PathBuf::from("steam/1/profile1/saves/history/1795000000.run.backup");
        let progress = PathBuf::from("steam/1/profile1/saves/progress.save");

        assert_eq!(
            classify(std::slice::from_ref(&run)),
            SaveChange {
                runs: true,
                live: false
            }
        );
        assert_eq!(
            classify(std::slice::from_ref(&live)),
            SaveChange {
                runs: false,
                live: true
            }
        );
        assert_eq!(
            classify(&[run, live]),
            SaveChange {
                runs: true,
                live: true
            }
        );
        assert_eq!(classify(&[backup, progress]), SaveChange::default());
    }

    #[test]
    fn reports_a_burst_of_changes_once_with_the_last_one_included() {
        let (sender, receiver) = mpsc::channel();
        let reports = Arc::new(Mutex::new(Vec::new()));
        let seen = reports.clone();
        let worker = thread::spawn(move || {
            report_when_quiet(&receiver, &move |change| seen.lock().unwrap().push(change));
        });

        sender
            .send(SaveChange {
                runs: false,
                live: true,
            })
            .unwrap();
        sender
            .send(SaveChange {
                runs: true,
                live: false,
            })
            .unwrap();
        drop(sender);
        worker.join().unwrap();

        // The sender went away mid-burst, so nothing is reported for it…
        assert!(reports.lock().unwrap().is_empty());

        let (sender, receiver) = mpsc::channel();
        let seen = reports.clone();
        let worker = thread::spawn(move || {
            report_when_quiet(&receiver, &move |change| seen.lock().unwrap().push(change));
        });
        sender
            .send(SaveChange {
                runs: false,
                live: true,
            })
            .unwrap();
        sender
            .send(SaveChange {
                runs: true,
                live: false,
            })
            .unwrap();
        thread::sleep(Duration::from_millis(QUIET_MS * 3));
        drop(sender);
        worker.join().unwrap();

        // …and once the folder goes quiet, both arrive in one report.
        assert_eq!(
            *reports.lock().unwrap(),
            vec![SaveChange {
                runs: true,
                live: true
            }]
        );
    }
}
