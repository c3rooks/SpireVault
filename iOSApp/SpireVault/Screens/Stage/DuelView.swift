import SwiftUI

/// Who stands on the stage and who is talking.
struct Duel: Equatable {
    var climber: String
    var speaker: Speaker
    var line: String

    enum Speaker: Equatable { case climber, boss }

    static let companionKey = "stage.companion"

    /// The companion setting: a character, or nil for a random one each time.
    static var companion: String? {
        get { UserDefaults.standard.string(forKey: companionKey).flatMap { Names.roster.contains($0) ? $0 : nil } }
        set { UserDefaults.standard.set(newValue, forKey: companionKey) }
    }

    static func roll() -> Duel {
        let climber = companion ?? Names.roster.randomElement() ?? "ironclad"
        let speaker: Speaker = Bool.random() ? .climber : .boss
        return Duel(climber: climber, speaker: speaker, line: Quotes.line(for: speaker, climber: climber, avoiding: nil))
    }

    /// The other one speaks next (the site alternates speakers).
    func nextLine(from who: Speaker? = nil) -> Duel {
        let speaker = who ?? (self.speaker == .climber ? .boss : .climber)
        return Duel(climber: climber, speaker: speaker, line: Quotes.line(for: speaker, climber: climber, avoiding: line))
    }
}

/// The climber facing the Architect on the ledge, laid out from the right
/// edge like the site's duel on a phone (stage.css: duel scale 0.64, the boss
/// 12pt from the edge, a 22pt gap, both feet on one ground line).
struct DuelView: View {
    @Binding var duel: Duel
    let width: CGFloat

    private static let stageUnit: CGFloat = 256 * 0.64
    private static let ground: CGFloat = Ledge.height - 9
    private static let bossRight: CGFloat = StageView.gutter - 4
    private static let gap: CGFloat = 22
    private static let bossHeight: CGFloat = stageUnit * 0.67
    private static let bossAspect: CGFloat = 512.0 / 820.0
    private static let bossArt = AppConfig.assetOrigin.appendingPathComponent("assets/stage/architect-ink-v4.webp")

    /// Each figure's art size and its height as a share of the stage.
    private static let climbers: [String: (aspect: CGFloat, share: CGFloat)] = [
        "ironclad": (387.0 / 640.0, 0.58), "silent": (314.0 / 640.0, 0.54), "defect": (601.0 / 640.0, 0.5),
        "regent": (330.0 / 640.0, 0.58), "necrobinder": (355.0 / 640.0, 0.56), "fool": (537.0 / 640.0, 0.5),
    ]

    var body: some View {
        let shape = Self.climbers[duel.climber] ?? (0.6, 0.55)
        let climberHeight = Self.stageUnit * shape.share
        let climberWidth = climberHeight * shape.aspect
        let bossWidth = Self.bossHeight * Self.bossAspect
        let bossLeft = width - Self.bossRight - bossWidth
        let climberLeft = bossLeft - Self.gap - climberWidth
        let speakerCenter = duel.speaker == .boss ? bossLeft + bossWidth * 0.55 : climberLeft + climberWidth * 0.55
        let speakerTop = Self.ground + (duel.speaker == .boss ? Self.bossHeight * 0.96 : climberHeight)

        ZStack(alignment: .topLeading) {
            Menu {
                Picker("Companion", selection: Binding(
                    get: { Duel.companion ?? "random" },
                    set: { picked in
                        Duel.companion = picked == "random" ? nil : picked
                        var next = Duel.roll()
                        next.speaker = .climber
                        duel = next.nextLine(from: .climber)
                    }
                )) {
                    Text("Random").tag("random")
                    ForEach(Names.roster, id: \.self) { Text(Names.character($0)).tag($0) }
                }
            } label: {
                Figure(url: Names.figure(duel.climber), breathe: 3.8)
                    .frame(width: climberWidth, height: climberHeight)
            }
            .accessibilityLabel("\(Names.character(duel.climber)). Change companion")
            .position(x: climberLeft + climberWidth / 2, y: StageView.height - Self.ground - climberHeight / 2)

            Button { duel = duel.nextLine(from: .boss) } label: {
                Figure(url: Self.bossArt, breathe: 5.2)
                    .frame(width: bossWidth, height: Self.bossHeight)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("The Architect. Make him speak")
            .position(x: bossLeft + bossWidth / 2, y: StageView.height - Self.ground - Self.bossHeight * 0.96 + Self.bossHeight / 2)

            Balloon(line: duel.line, tailX: speakerCenter, bottomY: StageView.height - speakerTop - 12, stageWidth: width) {
                duel = duel.nextLine()
            }
            .frame(width: width, height: StageView.height)
            .id(duel.line)
                .transition(.scale(scale: 0.85, anchor: .bottom).combined(with: .opacity))
        }
        .frame(width: width, height: StageView.height)
        .animation(.spring(response: 0.36, dampingFraction: 0.72), value: duel)
        .sensoryFeedback(.selection, trigger: duel.line)
    }
}

/// A figure inked the site's way: an outline all round and a hard shadow,
/// breathing gently from its feet.
private struct Figure: View {
    let url: URL?
    let breathe: Double
    @State private var up = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ArtImage([url])
            .shadow(color: Theme.ink, radius: 0, x: 1.5, y: 0)
            .shadow(color: Theme.ink, radius: 0, x: -1.5, y: 0)
            .shadow(color: Theme.ink, radius: 0, x: 0, y: 1.5)
            .shadow(color: Theme.ink, radius: 0, x: 0, y: -1.5)
            .shadow(color: Theme.ink, radius: 0, x: 3, y: 3)
            .scaleEffect(x: 1, y: up ? 1.02 : 1, anchor: .bottom)
            .onAppear {
                guard !reduceMotion else { return }
                withAnimation(.easeInOut(duration: breathe / 2).repeatForever(autoreverses: true)) { up = true }
            }
    }
}

/// The speech balloon: paper, a quiet outline and soft shadow, as wide as its
/// line needs (at most about half the stage), centered over the speaker but
/// kept inside the gutters, its tail dropping toward whoever speaks.
private struct Balloon: View {
    let line: String
    let tailX: CGFloat
    /// Where the balloon's bottom edge sits, down from the stage's top.
    let bottomY: CGFloat
    let stageWidth: CGFloat
    let tap: () -> Void

    private static let outline = Theme.ink.opacity(0.55)

    var body: some View {
        BalloonPlacement(maxWidth: min(stageWidth * 0.6, 230), tailX: tailX, bottomY: bottomY) {
            Button(action: tap) {
                // The site's phone balloon: 12pt bold, 6×10 padding.
                Text(line)
                    .font(Theme.text(12, .bold))
                    .foregroundStyle(Theme.onPaper)
                    .multilineTextAlignment(.leading)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Theme.paper))
                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(Self.outline, lineWidth: Theme.outline))
                    .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Theme.ink.opacity(0.4)).offset(x: 2, y: 2))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("\(line) Tap for another line.")
            // The tail: a turned square showing its two outlined sides.
            Rectangle()
                .fill(Theme.paper)
                .overlay {
                    Path { path in
                        path.move(to: CGPoint(x: 13, y: 0))
                        path.addLine(to: CGPoint(x: 13, y: 13))
                        path.addLine(to: CGPoint(x: 0, y: 13))
                    }
                    .stroke(Self.outline, lineWidth: Theme.outline)
                }
                .frame(width: 13, height: 13)
                .rotationEffect(.degrees(45))
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
    }
}

/// Places the balloon (first view) and its tail (second view) on the stage.
private struct BalloonPlacement: Layout {
    let maxWidth: CGFloat
    let tailX: CGFloat
    let bottomY: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        proposal.replacingUnspecifiedDimensions()
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard subviews.count == 2 else { return }
        let size = subviews[0].sizeThatFits(ProposedViewSize(width: maxWidth, height: nil))
        let left = min(max(bounds.minX + StageView.gutter, bounds.minX + tailX - size.width / 2), bounds.maxX - StageView.gutter - size.width)
        let top = bounds.minY + bottomY - size.height
        subviews[0].place(at: CGPoint(x: left, y: top), proposal: ProposedViewSize(size))
        let tailCenter = min(max(left + 18, bounds.minX + tailX), left + size.width - 18)
        subviews[1].place(at: CGPoint(x: tailCenter, y: top + size.height - 1), anchor: .center, proposal: ProposedViewSize(width: 13, height: 13))
    }
}

/// What the climbers and the Architect say (script.js CLIMBER_LINES, BOSSES).
enum Quotes {
    static let climberAny = [
        "Up we go.", "One more floor.", "Bring it.", "I've seen worse.", "I've trained for this.",
        "Block first. Strike harder.", "Show me the boss.", "Three acts. Easy.", "My deck is ready.",
        "The Spire bleeds today.", "Heart, I'm coming for you.", "Neow's blessing was enough.", "Ascension 9 or nothing.",
    ]

    static let climberOwn: [String: [String]] = [
        "ironclad": ["Anger. Steel. Repeat.", "Burning Blood keeps me going.", "Strength I trust.", "Bash first. Talk never.", "Block, anger, kill."],
        "silent": ["From the shadows.", "Silent. Deadly. Done.", "Daggers first.", "Poisons stack. So do bodies.", "Catalyst on full poison. Watch."],
        "defect": ["Channel. Defend. Destroy.", "Three orbs. One plan.", "Compute the kill.", "Lightning prefers your face.", "Frost and Focus. That's all."],
        "regent": ["Bow to the deck.", "My court awaits.", "The crown is heavy. So is my hammer.", "Kneel or fall. Either works."],
        "necrobinder": ["Bones remember.", "Death is a setback.", "I bound them. They bind back.", "The grave has a deck list."],
    ]

    static let architectAny = [
        "Cursed to fight forever, aren't you?", "Not even an introduction?", "I pity you. Kill...",
        "What are you after?", "You cannot change the past with anger.", "Annoying wretch! BE GONE!!",
    ]

    static let architectTo: [String: [String]] = [
        "ironclad": ["Return to the bottom, Ironclad."],
        "regent": ["The loud fool returns?", "I'll teach you some manners!"],
        "necrobinder": ["Vengeance is it? No thank you."],
        "silent": ["Vengeance is it? No thank you."],
        "defect": ["Repair you? Make me.", "You're back? Didn't I dismantle you?"],
    ]

    static func line(for speaker: Duel.Speaker, climber: String, avoiding last: String?) -> String {
        let pool = speaker == .climber
            ? climberAny + (climberOwn[climber] ?? [])
            : architectAny + (architectTo[climber] ?? [])
        return pool.filter { $0 != last }.randomElement() ?? "Up we go."
    }
}
