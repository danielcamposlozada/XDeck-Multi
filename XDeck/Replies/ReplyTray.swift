import AppKit
import Foundation
import WebKit

struct ReplySaveError: Error {}

/// The Replies sheet's model: replies.json, the secrets, the searches, publishing the user's own posts
/// and 𝕏's windows. (The Windows and Linux edition: desktop/src/main/reply-tray.ts.)
@MainActor
final class ReplyTray: ObservableObject {
    struct Message: Equatable {
        let text: String
        var isError = false
        var canUndo = false
    }

    @Published var store = ReplyStore()
    @Published var secrets = ReplySecrets()
    @Published private(set) var message: Message?
    @Published private(set) var isSearching = false
    /// The post being sent; one at a time.
    @Published private(set) var publishingID: String?
    /// 𝕏's page for the draft being posted, over the list.
    @Published private(set) var composer: ReplyComposer?
    /// Left 𝕏's page without a sign of the post: their cards ask whether they were posted.
    @Published private(set) var openedIDs: Set<String> = []
    /// replies.json couldn't be read: nothing works until it's fixed.
    @Published private(set) var isBroken = false

    private static let fileURL = AppConfig.configDirectoryUrl.appending(path: "replies.json")
    private let window = XWindow()
    /// The last card taken off the list, for Undo.
    private var lastFinished: String?
    /// The name each draft was last opened with.
    private var openedAs: [String: String] = [:]
    private var hasLoadedSecrets = false

    init() {
        do {
            let path = Self.fileURL.path(percentEncoded: false)
            let data = FileManager.default.fileExists(atPath: path) ? try Data(contentsOf: Self.fileURL) : nil
            store = try ReplyStore.parse(data)
            ReplyMedia.clean(keeping: Set(
                store.threads.flatMap { $0.files ?? [] } + store.posts.flatMap(\.allFiles)))
        } catch {
            isBroken = true
            let reason = (error as? ReplyStoreError)?.errorDescription ?? "replies.json couldn’t be read."
            message = Message(
                text: "\(reason) Fix it or delete it, then restart. It also keeps what the searches cost.",
                isError: true)
        }
    }

    /// When the sheet first opens rather than at launch, since macOS can ask before it lets the app read
    /// the Keychain.
    func loadSecrets() {
        guard !hasLoadedSecrets else { return }
        hasLoadedSecrets = true
        secrets = ReplySecrets.load()
    }

    /// Throws when it can't write: nothing that costs money must run if its cost can't be recorded.
    func save() throws {
        guard !isBroken else { throw ReplySaveError() }
        do {
            try store.serialized().write(to: Self.fileURL, options: .atomic)
        } catch {
            throw ReplySaveError()
        }
    }

    private func saveQuietly() {
        guard !isBroken else { return }
        do {
            try save()
        } catch {
            message = Message(text: "Couldn’t save replies.json. Changes will be lost when the app quits.", isError: true)
        }
    }

    /// How many chosen replies and posts wait, for the toolbar's Replies button.
    var count: Int { isBroken ? 0 : store.chosenThreads(now: Date()).count + store.waitingPosts.count }

    var canSearch: Bool {
        !isBroken && !isSearching && secrets.bearerToken != nil
            && store.remainingMicros(now: Date()) >= ReplyLimits.postsPerSearch * ReplyLimits.postReadMicros
    }

    // MARK: Searching

    func find() {
        guard canSearch, !store.searches.isEmpty, let token = secrets.bearerToken else { return }
        isSearching = true
        message = nil
        Task {
            do {
                let result = try await findThreads(token: token)
                let found = result.found == 1 ? "1 new thread" : "\(result.found) new threads"
                let capped = result.isCapped
                    ? " The \(ReplyText.dollars(store.capMicros)) limit stopped the search." : ""
                message = Message(
                    text: result.error ?? "\(found) to choose from.\(capped)", isError: result.error != nil)
            } catch {
                message = Message(text: "Couldn’t save replies.json, so the search didn’t run.", isError: true)
            }
            isSearching = false
        }
    }

    var canCopy: Bool {
        !isBroken && !(store.unansweredThreads.isEmpty && store.foundThreads(now: Date()).isEmpty)
    }

    func copyForClaude() {
        guard !isBroken, let text = store.exportThreads(now: Date()) else { return }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
        message = Message(text: "Copied. Paste it to Claude, then copy the answer and press Paste Replies.")
        saveQuietly()
    }

    func pasteReplies() {
        guard !isBroken else { return }
        let text = NSPasteboard.general.string(forType: .string) ?? ""
        if let result = store.importBatch(text, now: Date()) {
            message = Message(text: result.summary)
            saveQuietly()
        } else {
            message = Message(
                text: "The clipboard has no replies. Copy Claude’s whole code block and try again.", isError: true)
        }
    }

    func saveSettings(searches: String, minReplies: Int, maxAgeHours: Int, criteria: String) {
        store.searches = ReplyText.searches(searches.components(separatedBy: .newlines))
        store.minReplies = ReplyText.minReplies(minReplies)
        store.maxAgeHours = ReplyText.maxAge(maxAgeHours)
        store.criteria = ReplyText.clean(criteria, ReplyLimits.maxCriteria)
        saveQuietly()
    }

    func setCap(_ dollars: Double) {
        guard !isBroken, let cap = ReplyText.cap(dollars), cap != store.capDollars else { return }
        store.capDollars = cap
        saveQuietly()
    }

    /// The account the user usually replies from. Nothing else changes it.
    func setMainAccount(_ key: String) {
        store.mainAccount = key
        saveQuietly()
    }

    /// The account of one draft; the main one again with its key.
    func setAccount(_ key: String, of id: String) {
        let own = key == store.mainAccount ? nil : key
        if let index = store.threads.firstIndex(where: { $0.id == id }) {
            store.threads[index].account = own
        } else if let index = store.posts.firstIndex(where: { $0.id == id }) {
            store.posts[index].account = own
        }
        saveQuietly()
    }

    // MARK: Secrets

    func setBearerToken(_ token: String?) {
        let token = token?.trimmingCharacters(in: .whitespacesAndNewlines)
        if let token, token.isEmpty || token.contains(where: \.isWhitespace) { return }
        secrets.bearerToken = token
        saveSecrets(done: token == nil ? "Key removed." : "Key saved in the Keychain.")
    }

    private func saveSecrets(done: String) {
        message = secrets.save()
            ? Message(text: done)
            : Message(text: "The Keychain didn’t take it, so it lasts until the app quits.", isError: true)
    }

    /// 𝕏's page where the user allows this app to publish as the chosen account.
    func connect(clientID: String, accountKey: String) {
        let clientID = ReplyText.clientID(clientID)
        guard !isBroken, !clientID.isEmpty else {
            message = Message(text: "That isn’t a Client ID. Copy it from 𝕏’s developer console.", isError: true)
            return
        }
        store.clientId = clientID
        saveQuietly()
        let authorization = XAuthorization(clientID: clientID)
        window.open(authorization.url, accountKey: accountKey, title: "Connect Account") { [weak self] callback in
            guard let self else { return }
            Task {
                do {
                    let tokens = try await self.finishAuthorization(authorization, clientID: clientID, callback: callback)
                    self.secrets.accounts[accountKey] = tokens
                    self.saveSecrets(done: "Connected as @\(tokens.handle).")
                } catch {
                    let reason = (error as? XApiError)?.errorDescription
                    self.message = Message(text: reason ?? "The account wasn’t connected. Try again.", isError: true)
                }
            }
        }
    }

    func disconnect(accountKey: String) {
        secrets.accounts[accountKey] = nil
        saveSecrets(done: "Disconnected here. To end the permission itself, see Connected apps in 𝕏’s settings.")
    }

    // MARK: Threads and posts

    /// Adds a thread by its address, or a post of the user's own when there's none. Returns what's
    /// wrong, or nil.
    func add(url: String, text: String) -> String? {
        guard !isBroken else { return "replies.json couldn’t be read." }
        let url = url.trimmingCharacters(in: .whitespacesAndNewlines)
        let isEmptyText = text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        if url.isEmpty, isEmptyText { return "Paste a link, write a post, or both." }
        if url.isEmpty {
            guard store.addPost(text, now: Date()) else { return "That post is already waiting." }
        } else if !store.addThread(url: url, reply: text, now: Date()) {
            return "That isn’t a link to a post on 𝕏. Open the thread and copy its address."
        }
        message = nil
        saveQuietly()
        return nil
    }

    /// Reply Later, on a post's menu.
    func addPost(at url: URL, saying text: String) {
        guard !isBroken, store.addThread(url: url.absoluteString, reply: "", now: Date(), saying: text) else { return }
        message = nil
        saveQuietly()
    }

    func editReply(_ id: String, _ text: String) {
        let text = String(text.prefix(ReplyLimits.maxReply))
        // An empty reply would take the card away while it's being rewritten.
        guard let index = store.threads.firstIndex(where: { $0.id == id }), store.threads[index].reply != text,
              store.threads[index].isManual == true
                  || !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        store.threads[index].reply = text
        store.threads[index].isEdited = true
        saveQuietly()
    }

    func openReply(_ id: String, as account: ReplyAccount) {
        guard let thread = store.threads.first(where: { $0.id == id }) else { return }
        openComposer(id, isReply: true, url: thread.replyIntentURL, files: thread.files ?? [], parts: [], account: account)
    }

    /// 𝕏's page with the text in it, and then the files. The user posts it there.
    private func openComposer(
        _ id: String, isReply: Bool, url: URL, files: [String], parts: [ThreadPart], account: ReplyAccount
    ) {
        composer?.close()
        message = nil
        openedAs[id] = account.name
        composer = ReplyComposer(
            draftID: id, isReply: isReply, url: url, files: files, parts: parts, account: account
        ) { [weak self] _ in self?.markPosted(id, isReply: isReply) }
    }

    /// 𝕏 shows the new post: the draft is done. Its page stays until the user goes back.
    private func markPosted(_ id: String, isReply: Bool) {
        if isReply { finishThread(id, status: .posted) } else { finishPost(id, status: .posted) }
        message = Message(text: "Posted as \(openedAs[id] ?? "").")
    }

    /// Back to the drafts, with what was written on 𝕏's page. Without a sign of the post, its card asks.
    func closeComposer() {
        guard let composer else { return }
        composer.close()
        if case .posted = composer.phase {} else {
            if composer.hasLeft { openedIDs.insert(composer.draftID) }
            store.takeBack(composer.texts, ids: [composer.draftID] + composer.parts.map(\.id))
            saveQuietly()
        }
        self.composer = nil
    }

    /// "Did it post?" answered on 𝕏's page.
    func confirmPosted() {
        guard let composer else { return }
        if composer.isReply {
            finishThread(composer.draftID, status: .posted)
        } else {
            finishPost(composer.draftID, status: .posted)
        }
        composer.close()
        self.composer = nil
    }

    // MARK: Files

    /// Adds pictures or videos to a thread's reply or to a post of the user's own.
    func addFiles(_ urls: [URL], to id: String) {
        guard !isBroken, publishingID != id else { return }
        var problem: String?
        for url in urls {
            guard files(of: id).count < ReplyFiles.maxPerPost else {
                problem = "𝕏 takes up to \(ReplyFiles.maxPerPost) files in a post."
                break
            }
            switch ReplyMedia.add(url) {
            case .success(let name): setFiles(files(of: id) + [name], of: id)
            case .failure(let error): problem = error.errorDescription
            }
        }
        message = problem.map { Message(text: $0, isError: true) }
        saveQuietly()
    }

    func removeFile(_ name: String, from id: String) {
        guard publishingID != id else { return }
        setFiles(files(of: id).filter { $0 != name }, of: id)
        ReplyMedia.remove(name)
        saveQuietly()
    }

    private func files(of id: String) -> [String] {
        store.threads.first { $0.id == id }?.files ?? store.posts.first { $0.id == id }?.files
            ?? store.posts.lazy.flatMap(\.parts).first { $0.id == id }?.files ?? []
    }

    private func setFiles(_ files: [String], of id: String) {
        if let index = store.threads.firstIndex(where: { $0.id == id }) {
            store.threads[index].files = files
        } else if let index = store.posts.firstIndex(where: { $0.id == id }) {
            store.posts[index].files = files
        } else {
            store.updatePart(id) { $0.files = files }
        }
    }

    // MARK: Finished

    private func reportFinished(_ id: String) {
        openedIDs.remove(id)
        lastFinished = id
        message = Message(text: "Moved to Finished. Nothing changed on 𝕏.", canUndo: true)
    }

    func undoFinish() {
        if let lastFinished { putBack(lastFinished) }
    }

    func putBack(_ id: String) {
        lastFinished = nil
        store.putBack(id)
        message = nil
        saveQuietly()
    }

    func openThread(_ id: String, accountKey: String) {
        guard let thread = store.threads.first(where: { $0.id == id }) else { return }
        window.open(thread.url, accountKey: accountKey, title: "Thread")
    }

    func finishThread(_ id: String, status: ReplyThread.Status, isAutomated: Bool = false) {
        guard let index = store.threads.firstIndex(where: { $0.id == id }) else { return }
        reportFinished(id)
        store.threads[index].status = status
        store.threads[index].postedAs = status == .posted ? openedAs[id] : nil
        if isAutomated { store.hideAutomated(store.threads[index].handle) }
        saveQuietly()
    }

    func editPost(_ id: String, _ text: String) {
        let text = String(text.prefix(ReplyLimits.maxReply))
        guard publishingID != id, let index = store.posts.firstIndex(where: { $0.id == id }),
              store.posts[index].status == .open, store.posts[index].text != text,
              !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        store.posts[index].text = text
        saveQuietly()
    }

    // MARK: The other posts of a thread

    func addPart(to id: String) {
        guard !isBroken, publishingID != id else { return }
        store.addPart(to: id)
        saveQuietly()
    }

    func editPart(_ id: String, _ text: String) {
        store.updatePart(id) { $0.text = String(text.prefix(ReplyLimits.maxReply)) }
        saveQuietly()
    }

    func removePart(_ id: String, from postID: String) {
        guard let index = store.posts.firstIndex(where: { $0.id == postID }) else { return }
        files(of: id).forEach(ReplyMedia.remove)
        store.posts[index].more?.removeAll { $0.id == id }
        saveQuietly()
    }

    func openPost(_ id: String, as account: ReplyAccount) {
        guard let post = store.posts.first(where: { $0.id == id }) else { return }
        openComposer(id, isReply: false, url: post.intentURL, files: post.files ?? [],
            parts: post.parts.filter { !$0.isEmpty }, account: account)
    }

    func finishPost(_ id: String, status: OwnPost.Status) {
        guard publishingID != id, let index = store.posts.firstIndex(where: { $0.id == id }) else { return }
        reportFinished(id)
        store.posts[index].status = status
        store.posts[index].postedAs = status == .posted ? openedAs[id] : nil
        saveQuietly()
    }

    /// One confirmed press of Publish, for one post, at the price the button showed.
    func publishPost(_ id: String, accountKey: String, shownMicros: Int) {
        guard !isBroken, publishingID == nil, let post = store.posts.first(where: { $0.id == id }),
              let handle = secrets.accounts[accountKey]?.handle else { return }
        guard post.costMicros == shownMicros else {
            message = Message(text: "This post now costs \(ReplyText.price(post.costMicros)). Press Publish again.")
            return
        }
        publishingID = id
        message = nil
        Task {
            do {
                try await publish(postID: id, accountKey: accountKey)
                message = Message(text: "Published as @\(handle).")
            } catch {
                let reason = (error as? XApiError)?.errorDescription
                message = Message(
                    text: reason ?? "It wasn’t published: replies.json couldn’t be saved or 𝕏 couldn’t be reached.",
                    isError: true)
            }
            publishingID = nil
        }
    }
}

/// 𝕏's own page, signed in as an account of the deck. Links out of 𝕏 open in the browser.
@MainActor
class XPage: NSObject, WKNavigationDelegate, WKUIDelegate {
    func makeWebView(accountKey: String) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = AccountSessions.dataStore(for: accountKey)
        let webView = WKWebView(frame: NSRect(x: 0, y: 0, width: 640, height: 760), configuration: configuration)
        webView.customUserAgent = WebView.safariUserAgent
        webView.navigationDelegate = self
        webView.uiDelegate = self
        return webView
    }

    /// Whether the address was 𝕏's answer to Connect Account, which isn't a page to show.
    func takeCallback(_ url: URL) -> Bool { false }

    func webView(
        _ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url, navigationAction.targetFrame?.isMainFrame != false else {
            decisionHandler(.allow)
            return
        }
        if takeCallback(url) {
            decisionHandler(.cancel)
            return
        }
        if Coordinator.xLink(url) != nil || url.scheme == "about" {
            decisionHandler(.allow)
            return
        }
        decisionHandler(.cancel)
        if url.scheme == "https" || url.scheme == "http" { NSWorkspace.shared.open(url) }
    }

    /// Links that ask for a new window open in the browser.
    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url, url.scheme == "https" { NSWorkspace.shared.open(url) }
        return nil
    }

    /// The clip or picture the user attaches to a reply.
    func webView(
        _ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping @MainActor ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        completionHandler(panel.runModal() == .OK ? panel.urls : nil)
    }
}

/// 𝕏's page in a window of its own: a thread to look at, or Connect Account.
@MainActor
final class XWindow: XPage, NSWindowDelegate {
    private var window: NSWindow?
    private var onCallback: (@MainActor (URL) -> Void)?

    /// With `onCallback`, the window closes when 𝕏 sends it to the callback address.
    func open(_ url: URL, accountKey: String, title: String, onCallback: (@MainActor (URL) -> Void)? = nil) {
        window?.close()
        let webView = makeWebView(accountKey: accountKey)
        let window = NSWindow(
            contentRect: webView.frame, styleMask: [.titled, .closable, .resizable, .miniaturizable],
            backing: .buffered, defer: false)
        window.title = title
        window.isReleasedWhenClosed = false
        window.contentView = webView
        window.delegate = self
        window.center()
        self.window = window
        self.onCallback = onCallback
        webView.load(URLRequest(url: url))
        window.makeKeyAndOrderFront(nil)
    }

    func windowWillClose(_ notification: Notification) {
        guard notification.object as? NSWindow === window else { return }
        window = nil
        onCallback = nil
    }

    override func takeCallback(_ url: URL) -> Bool {
        guard XAuthorization.isCallback(url), let report = onCallback else { return false }
        window?.close()
        report(url)
        return true
    }
}
