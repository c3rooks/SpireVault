import SwiftUI

/// The painted places the duel happens in (Web/lib/ui/stage-scene-list.js).
///
/// Each stage is dealt a scene from a shuffled deck, a new one every time it
/// is shown; every scene shows once before any shows again, and the deck's
/// place is remembered across launches, like the site.
struct StageScene: Sendable, Hashable {
    let id: String
    let label: String
    /// The height of the picture (0 top, 1 bottom) that sits on the stage's bottom edge.
    let focus: CGFloat
    /// How strongly the dark settles over the room.
    let veil: Double

    var url: URL { AppConfig.assetOrigin.appendingPathComponent("assets/stage/scenes/\(id)-1920-v1.webp") }
    /// The pictures are 3:1.
    static let ratio: CGFloat = 3

    static let all: [StageScene] = [
        .init(id: "glory", label: "The Hall of Glory", focus: 0.86, veil: 0.14),
        .init(id: "hive", label: "The Hive", focus: 0.86, veil: 0.14),
        .init(id: "study", label: "The Architect's observatory", focus: 0.87, veil: 0.06),
        .init(id: "overgrowth", label: "The Overgrowth", focus: 0.86, veil: 0.14),
        .init(id: "underdocks", label: "The Underdocks", focus: 0.86, veil: 0.14),
        .init(id: "campfire", label: "The rest site", focus: 0.86, veil: 0.14),
        .init(id: "merchant", label: "The merchant's tent", focus: 0.87, veil: 0.14),
        .init(id: "crystal", label: "The Crystal Depths", focus: 0.86, veil: 0.14),
        .init(id: "aurora", label: "The Frozen Ledge", focus: 0.86, veil: 0.14),
        .init(id: "embers", label: "The Ember Wastes", focus: 0.86, veil: 0.16),
        .init(id: "clouds", label: "Above the clouds", focus: 0.86, veil: 0.24),
        .init(id: "crypt", label: "The Ossuary", focus: 0.86, veil: 0.14),
    ]
}

/// The shuffled deck of scenes, kept between launches.
enum SceneDeck {
    private static let orderKey = "stage.deck.order"
    private static let nextKey = "stage.deck.next"

    /// The next scene, never the same as `avoid` twice in a row.
    static func deal(avoiding avoid: String? = nil) -> StageScene {
        let ids = StageScene.all.map(\.id)
        var order = UserDefaults.standard.stringArray(forKey: orderKey) ?? []
        var next = UserDefaults.standard.integer(forKey: nextKey)
        if Set(order) != Set(ids) || next >= order.count {
            order = ids.shuffled()
            if order.first == avoid, order.count > 1 { order.swapAt(0, 1) }
            next = 0
        }
        let id = order[next]
        UserDefaults.standard.set(order, forKey: orderKey)
        UserDefaults.standard.set(next + 1, forKey: nextKey)
        return StageScene.all.first { $0.id == id } ?? StageScene.all[0]
    }
}

/// The painted picture, filling the stage the way the site's plate does: as
/// wide as the stage, or as wide as it must be to fill the height down to the
/// scene's focus line, anchored bottom right where the duel stands. The camera
/// eases slowly in and out around the duel's feet.
struct ScenePlate: View {
    let scene: StageScene
    @State private var zoomed = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        GeometryReader { geo in
            let width = max(geo.size.width, geo.size.height * StageScene.ratio / scene.focus)
            let height = width / StageScene.ratio
            ArtImage([scene.url], contentMode: .fill)
                .frame(width: width, height: height)
                .scaleEffect(zoomed ? 1.06 : 1, anchor: UnitPoint(x: 0.88, y: scene.focus))
                .offset(x: geo.size.width - width, y: geo.size.height - height * scene.focus)
        }
        .clipped()
        .overlay(Theme.ink.opacity(scene.veil))
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 26).repeatForever(autoreverses: true)) { zoomed = true }
        }
        .accessibilityHidden(true)
    }
}
