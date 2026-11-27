import SwiftUI
import UIKit

/// Game art from the site, kept on the phone after the first load.
///
/// Tries each address in turn (an HD file first, the smaller one if the HD
/// set lacks it). Decoded pictures stay in memory; the files stay in the
/// app's URL cache, sized at launch (`ArtCache.configure`).
struct ArtImage: View {
    let urls: [URL]
    var contentMode: ContentMode = .fit

    @State private var image: UIImage?

    init(_ urls: [URL?], contentMode: ContentMode = .fit) {
        self.urls = urls.compactMap { $0 }
        self.contentMode = contentMode
    }

    var body: some View {
        Group {
            if let image {
                Image(uiImage: image).resizable().interpolation(.high).aspectRatio(contentMode: contentMode)
            } else {
                Color.clear
            }
        }
        .task(id: urls) { image = await ArtCache.shared.image(for: urls) }
    }
}

actor ArtCache {
    static let shared = ArtCache()
    private var decoded: [URL: UIImage] = [:]

    /// A larger URL cache, so the art survives relaunches.
    nonisolated static func configure() {
        URLCache.shared = URLCache(memoryCapacity: 24 << 20, diskCapacity: 300 << 20)
    }

    func image(for urls: [URL]) async -> UIImage? {
        for url in urls {
            if let hit = decoded[url] { return hit }
            var request = URLRequest(url: url)
            request.cachePolicy = .returnCacheDataElseLoad
            guard let (data, response) = try? await URLSession.shared.data(for: request),
                  (response as? HTTPURLResponse)?.statusCode == 200,
                  let image = UIImage(data: data)
            else { continue }
            decoded[url] = image
            return image
        }
        return nil
    }
}
