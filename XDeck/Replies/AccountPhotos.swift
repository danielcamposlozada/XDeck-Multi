import AppKit

/// The profile photos of the deck's accounts, for the Replies sheet, by @name. 𝕏's pages say where each
/// one is (shared/scripts/findAvatar.js); only those of the deck's own accounts are fetched, once per
/// change, and a copy stays in the settings folder's avatars. (The Windows and Linux edition:
/// desktop/src/main/account-photos.ts.)
@MainActor
final class AccountPhotos: ObservableObject {
    static let shared = AccountPhotos()

    @Published private(set) var images: [String: NSImage] = [:]
    private var sources: [String: URL] = [:]
    private var wanted: Set<String> = []
    private var fetched: [String: URL] = [:]
    private static let directoryURL = AppConfig.configDirectoryUrl.appending(path: "avatars")
    /// No cookies: a photo's address is public.
    private static let session = URLSession(configuration: .ephemeral)

    private struct Message: Decodable {
        let type: String
        let body: String
    }

    /// The name and address in a page's "avatar" message; nil for any other message.
    nonisolated static func message(_ text: String) -> (name: String, source: String)? {
        guard text.hasPrefix(#"{"type":"avatar""#), let data = text.data(using: .utf8),
              let message = try? JSONDecoder().decode(Message.self, from: data) else { return nil }
        let parts = message.body.split(separator: " ").map(String.init)
        return parts.count == 2 ? (parts[0], parts[1]) : ("", "")
    }

    /// The accounts whose photos are needed. The saved copies show right away.
    func want(_ handles: [String]) {
        for handle in handles.map({ $0.lowercased() }) where wanted.insert(handle).inserted {
            if let image = NSImage(contentsOf: Self.fileURL(handle)) { images[handle] = image }
            fetch(handle)
        }
    }

    func receive(name: String, source: String) {
        let handle = ReplyText.normalizeHandle(name).lowercased()
        guard !handle.isEmpty, let url = URL(string: source), url.scheme == "https", url.host == "pbs.twimg.com",
              url.path.hasPrefix("/profile_images/"), sources.count < 200 || sources[handle] != nil else { return }
        sources[handle] = url
        fetch(handle)
    }

    private static func fileURL(_ handle: String) -> URL { directoryURL.appending(path: handle) }

    private func fetch(_ handle: String) {
        guard wanted.contains(handle), let source = sources[handle], fetched[handle] != source else { return }
        fetched[handle] = source
        // The page asks for a small one; this size looks sharp on any screen.
        let sharp = URL(string: source.absoluteString.replacingOccurrences(of: "_normal.", with: "_200x200.")) ?? source
        Task {
            guard let (data, response) = try? await Self.session.data(from: sharp),
                  (response as? HTTPURLResponse)?.statusCode == 200, data.count < 2_000_000,
                  let image = NSImage(data: data) else {
                fetched[handle] = nil
                return
            }
            images[handle] = image
            try? FileManager.default.createDirectory(at: Self.directoryURL, withIntermediateDirectories: true)
            try? data.write(to: Self.fileURL(handle), options: .atomic)
        }
    }
}
