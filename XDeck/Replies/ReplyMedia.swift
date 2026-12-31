import AppKit
import QuickLookThumbnailing
import UniformTypeIdentifiers
import WebKit

/// The pictures and videos of the replies: copies in the settings folder's replies-media, so they stay
/// whatever happens to the originals (and the sandbox lets the app read them again after a restart).
/// (The Windows and Linux edition: desktop/src/main/reply-media.ts.)
enum ReplyMedia {
    static let directoryURL = AppConfig.configDirectoryUrl.appending(path: "replies-media")
    static let types: [UTType] = [.jpeg, .png, .gif, .webP, .mpeg4Movie, .quickTimeMovie]

    static func url(_ name: String) -> URL { directoryURL.appending(path: name) }

    static func exists(_ name: String) -> Bool {
        FileManager.default.fileExists(atPath: url(name).path(percentEncoded: false))
    }

    /// Copies a file the user picked or dropped. Returns its name here, or what's wrong with it.
    static func add(_ source: URL) -> Result<String, ReplyStoreError> {
        let isScoped = source.startAccessingSecurityScopedResource()
        defer { if isScoped { source.stopAccessingSecurityScopedResource() } }
        let original = source.lastPathComponent
        guard ReplyFiles.mimeType(original) != nil else {
            return .failure(ReplyStoreError(errorDescription: "\(original): 𝕏 takes JPG, PNG, GIF, WebP, MP4 and MOV."))
        }
        let size = (try? source.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
        guard size <= ReplyFiles.maxBytes else {
            return .failure(ReplyStoreError(
                errorDescription: "\(original) is too big: up to \(ReplyFiles.maxBytes / 1_000_000) MB."))
        }
        let name = ReplyFiles.storedName(original)
        do {
            try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
            try FileManager.default.copyItem(at: source, to: url(name))
            return .success(name)
        } catch {
            return .failure(ReplyStoreError(errorDescription: "\(original) couldn’t be copied."))
        }
    }

    static func remove(_ name: String) {
        guard ReplyFiles.isStoredName(name) else { return }
        try? FileManager.default.removeItem(at: url(name))
    }

    /// Deletes the copies no reply or post uses any more.
    static func clean(keeping names: Set<String>) {
        let found = (try? FileManager.default.contentsOfDirectory(atPath: directoryURL.path(percentEncoded: false))) ?? []
        found.filter { !names.contains($0) }.forEach(remove)
    }

    @MainActor
    static func thumbnail(_ name: String, side: CGFloat, scale: CGFloat) async -> NSImage? {
        let request = QLThumbnailGenerator.Request(
            fileAt: url(name), size: CGSize(width: side, height: side), scale: scale, representationTypes: .thumbnail)
        return try? await QLThumbnailGenerator.shared.generateBestRepresentation(for: request).nsImage
    }
}

/// Puts files in the post 𝕏's page is writing, as if they had been picked there. It only fills in the
/// file field: the user looks at the post and presses Reply or Post.
@MainActor
enum ReplyAttacher {
    /// 𝕏's page can't see or change what runs in this world.
    private static let world = WKContentWorld.world(name: "xdeck-replies")
    private static let chunkBytes = 3 * 1024 * 1024
    private static let patience: Duration = .seconds(180)

    /// The composer's file field: the one of its last post, never the one of the timeline behind it.
    private static let field = """
        const field = [...document.querySelectorAll('[role="dialog"] form')].at(-1)?.querySelector('input[type="file"]') ?? null;
        """

    /// Waits for the composer, which can take a while when the account has to sign in first.
    /// False when it never came or didn't take the files.
    static func attach(_ names: [String], to webView: WKWebView) async -> Bool {
        let files = names.filter(ReplyMedia.exists)
        guard !files.isEmpty else { return names.isEmpty }
        let clock = ContinuousClock()
        let deadline = clock.now + patience
        while clock.now < deadline, !Task.isCancelled {
            try? await Task.sleep(for: .milliseconds(400))
            guard !Task.isCancelled else { return true } // Closed: nothing to report.
            guard await run("\(field) return field !== null;", in: webView) == true else { continue }
            if await send(files, to: webView) { return true }
            try? await Task.sleep(for: .seconds(1))
        }
        return false
    }

    /// The next post of a thread, after the one just filled in.
    static func addPost(_ text: String, afterFiles hasFiles: Bool, to webView: WKWebView) async -> Bool {
        await run(
            "return await \(WebViewConfigurations.addThreadPost)(text, hasFiles);",
            ["text": text, "hasFiles": hasFiles], in: webView) == true
    }

    /// 𝕏's page is ready to write in. It can take a while when the account has to sign in first.
    static func waitForComposer(_ webView: WKWebView) async -> Bool {
        let clock = ContinuousClock()
        let deadline = clock.now + patience
        while clock.now < deadline, !Task.isCancelled {
            if await run("\(field) return field !== null;", in: webView) == true { return true }
            try? await Task.sleep(for: .milliseconds(400))
        }
        return false
    }

    private static func send(_ names: [String], to webView: WKWebView) async -> Bool {
        guard await run("window.xdeckFiles = []; return true;", in: webView) == true else { return false }
        for name in names {
            guard let type = ReplyFiles.mimeType(name), let data = try? Data(contentsOf: ReplyMedia.url(name)) else {
                return false
            }
            let isStarted = await run(
                "if (!window.xdeckFiles) return false; window.xdeckFiles.push({ name, type, parts: [] }); return true;",
                ["name": ReplyFiles.displayName(name), "type": type], in: webView)
            guard isStarted == true else { return false }
            for start in stride(from: 0, to: data.count, by: chunkBytes) {
                let chunk = data[start..<min(start + chunkBytes, data.count)].base64EncodedString()
                // The page loaded again meanwhile: start over.
                let isTaken = await run(
                    """
                    const file = window.xdeckFiles?.at(-1);
                    if (!file) return false;
                    file.parts.push(Uint8Array.from(atob(chunk), (character) => character.charCodeAt(0)));
                    return true;
                    """, ["chunk": chunk], in: webView)
                guard isTaken == true else { return false }
            }
        }
        return await run(
            """
            \(field)
            if (!field || !window.xdeckFiles) return false;
            const transfer = new DataTransfer();
            for (const { name, type, parts } of window.xdeckFiles) transfer.items.add(new File(parts, name, { type }));
            delete window.xdeckFiles;
            field.files = transfer.files;
            if (field.files.length === 0) return false;
            field.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
            """, in: webView) == true
    }

    private static func run(_ script: String, _ arguments: [String: Any] = [:], in webView: WKWebView) async -> Bool? {
        let result = try? await webView.callAsyncJavaScript(
            script, arguments: arguments, in: nil, contentWorld: world)
        return result as? Bool
    }
}
