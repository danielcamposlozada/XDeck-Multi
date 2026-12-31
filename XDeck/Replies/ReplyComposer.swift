import AppKit
import WebKit

/// 𝕏's own reply (or post) page, open inside the Replies sheet, signed in as one account. The app puts
/// the draft's files and the other posts of a thread in it (`ReplyAttacher`) and reads whether it was posted; the user presses Reply.
/// (The Windows and Linux edition: desktop/src/main/reply-composer.ts.)
@MainActor
final class ReplyComposer: ObservableObject {
    enum Phase: Equatable { case writing, posted(URL), unsure }
    enum FilesState: Equatable { case ready, adding, failed }

    let draftID: String
    let isReply: Bool
    let account: ReplyAccount
    let files: [String]
    /// The posts after the first one.
    let parts: [ThreadPart]
    /// What the page's posts say, as last read. Empty until everything is in place.
    private(set) var texts: [String] = []
    let webView: WKWebView
    @Published private(set) var phase: Phase = .writing
    @Published private(set) var filesState: FilesState = .ready
    /// The @name 𝕏 shows on the reply, when it isn't the account's.
    @Published private(set) var otherName: String?
    /// 𝕏's page left the reply, so it may have been posted.
    private(set) var hasLeft = false

    private let url: URL
    private let page = XPage()
    private let openedAt = Date()
    private var attaching: Task<Void, Never>?
    private var watching: Task<Void, Never>?
    private static let world = WKContentWorld.world(name: "xdeck-replies")
    /// How long the new post can take to appear before the sheet asks.
    private static let patience: TimeInterval = 8

    private struct Reading: Decodable {
        let isWriting: Bool
        let account: String
        let photo: String
        let texts: [String]
        let posts: [String]
    }

    init(draftID: String, isReply: Bool, url: URL, files: [String], parts: [ThreadPart], account: ReplyAccount,
         onPosted: @escaping @MainActor (URL) -> Void) {
        self.draftID = draftID
        self.isReply = isReply
        self.account = account
        self.files = files
        self.parts = parts
        self.url = url
        webView = page.makeWebView(accountKey: account.key)
        webView.load(URLRequest(url: url))
        attach()
        watching = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(500))
                guard let self, !Task.isCancelled else { return }
                if let url = await self.look() {
                    onPosted(url)
                    return
                }
            }
        }
    }

    func attach() {
        guard !files.isEmpty || !parts.isEmpty else { return }
        attaching?.cancel()
        filesState = .adding
        attaching = Task { [weak self, files, parts, webView] in
            let isDone = await Self.fill(webView, files: files, parts: parts)
            guard !Task.isCancelled else { return }
            self?.filesState = isDone ? .ready : .failed
        }
    }

    /// Try Again. Part of a thread may be there already, so the page starts over.
    func retry() {
        if !parts.isEmpty { webView.load(URLRequest(url: url)) }
        attach()
    }

    private static func fill(_ webView: WKWebView, files: [String], parts: [ThreadPart]) async -> Bool {
        guard await ReplyAttacher.waitForComposer(webView), await ReplyAttacher.attach(files, to: webView) else {
            return false
        }
        var hasFiles = !files.isEmpty
        for part in parts {
            guard !Task.isCancelled, await ReplyAttacher.addPost(part.text, afterFiles: hasFiles, to: webView),
                  await ReplyAttacher.attach(part.files ?? [], to: webView) else { return false }
            hasFiles = part.files?.isEmpty == false
        }
        return true
    }

    func close() {
        attaching?.cancel()
        watching?.cancel()
        webView.stopLoading()
    }

    private var wasWriting = false
    private var leftAt: Date?
    private var olderPosts: Set<String> = []

    /// One look at the page. Returns the new post once it's there.
    private func look() async -> URL? {
        let result = try? await webView.evaluateJavaScript(
            WebViewConfigurations.readComposer, in: nil, contentWorld: Self.world)
        guard let text = result as? String,
              let reading = try? JSONDecoder().decode(Reading.self, from: Data(text.utf8)) else { return nil }
        if reading.isWriting {
            wasWriting = true
            hasLeft = false
            leftAt = nil
            if phase != .writing { phase = .writing }
            if filesState == .ready { texts = reading.texts }
            olderPosts.formUnion(reading.posts)
            let name = ReplyText.normalizeHandle(reading.account)
            guard !name.isEmpty else { return nil }
            AccountPhotos.shared.receive(name: name, source: reading.photo)
            let other = account.handle.map { $0.lowercased() != name.lowercased() } == true ? "@\(name)" : nil
            if otherName != other { otherName = other }
            return nil
        }
        guard wasWriting else { return nil }
        hasLeft = true
        let left = leftAt ?? Date()
        leftAt = left
        if let handle = account.handle, let url = PostedReply.find(
            in: reading.posts.filter { !olderPosts.contains($0) }, by: handle, since: openedAt) {
            phase = .posted(url)
            attaching?.cancel()
            filesState = .ready
            return url
        }
        if Date().timeIntervalSince(left) > Self.patience, phase == .writing { phase = .unsure }
        return nil
    }
}
