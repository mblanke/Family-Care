import SwiftUI

/// Loads wound photos through the authenticated API client (AsyncImage cannot re-login)
/// and keeps them in memory for the session. Nothing is written to disk.
@MainActor
enum WoundPhotoCache {
    private static let cache = NSCache<NSNumber, UIImage>()

    static func image(_ id: Int) async -> UIImage? {
        if let hit = cache.object(forKey: NSNumber(value: id)) { return hit }
        guard let data = try? await APIClient.shared.getData("/api/wounds/photos/\(id)"),
              let image = UIImage(data: data) else { return nil }
        cache.setObject(image, forKey: NSNumber(value: id))
        return image
    }
}

struct WoundPhotoView: View {
    var photoId: Int
    var label: String
    @State private var image: UIImage?
    @State private var failed = false

    var body: some View {
        // The photo is an overlay so its pixel size never drives layout (a scaledToFill image
        // would otherwise push its container wider than the screen).
        Color(.systemGray5)
            .overlay {
                if let image {
                    Image(uiImage: image).resizable().scaledToFill()
                } else if failed {
                    Image(systemName: "photo.badge.exclamationmark").foregroundStyle(FH.inkSoft)
                } else {
                    ProgressView()
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 10))
        .accessibilityLabel(label)
        .task(id: photoId) {
            image = await WoundPhotoCache.image(photoId)
            failed = image == nil
        }
    }
}
