import Foundation

struct XApiError: LocalizedError {
    let errorDescription: String?
    var status = 0

    init(_ message: String, status: Int = 0) {
        errorDescription = message
        self.status = status
    }
}

/// Requests to 𝕏's API: recent search, users, and creating a post. No endpoint here replies, likes or
/// follows. (The Windows and Linux edition: desktop/src/main/xapi.ts and xpost.ts.)
enum XApi {
    static let base = "https://api.x.com/2"
    /// Nothing is kept on disk: no cache, no cookies.
    private static let session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 20
        configuration.timeoutIntervalForResource = 20
        return URLSession(configuration: configuration)
    }()

    static func send(_ request: URLRequest) async throws -> (status: Int, body: [String: Any]) {
        let (data, response) = try await session.data(for: request)
        let body = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        return ((response as? HTTPURLResponse)?.statusCode ?? 0, body ?? [:])
    }

    static func get(_ path: String, _ parameters: [(String, String)], token: String) -> URLRequest {
        var request = URLRequest(url: URL(string: "\(base)\(path)?\(form(parameters))")!)
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        return request
    }

    /// Percent-encoded name=value pairs, for an address or a form's body.
    static func form(_ parameters: [(String, String)]) -> String {
        let allowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        return parameters.map { name, value in
            "\(name)=\(value.addingPercentEncoding(withAllowedCharacters: allowed) ?? "")"
        }.joined(separator: "&")
    }

    /// The search as typed, plus what every search needs: only posts that start a busy thread.
    static func threadQuery(_ search: String, minReplies: Int) -> String {
        let hasMinimum = ReplyText.matches(search, "\\bmin_replies:", caseInsensitive: true)
        let threshold = minReplies > 0 && !hasMinimum ? " min_replies:\(minReplies)" : ""
        return "(\(search)) -is:retweet -is:reply -is:quote\(threshold)"
    }

    static func errorText(status: Int, body: [String: Any]) -> String {
        switch status {
        case 401: return "𝕏 didn’t accept the key. Check that it’s the app’s Bearer Token."
        case 402: return "The developer account has no credits left, or reached its own spending limit."
        case 429: return "𝕏 asked to wait. Try again in a few minutes."
        default:
            guard let detail = body["detail"] as? String, !detail.isEmpty else {
                return "𝕏’s API answered with an error (\(status))."
            }
            return "𝕏’s API: \(detail.prefix(200))"
        }
    }
}

struct FindThreadsResult {
    /// New threads to choose from.
    var found = 0
    /// Left out because the profile says it's automated.
    var automated = 0
    /// The cap stopped the run before it was done.
    var isCapped = false
    var error: String?
}

// MARK: - Finding threads

extension ReplyTray {
    /// Find Threads: the next searches of the list, then the authors of the busiest threads found.
    /// Throws only when replies.json can't be saved, before anything is asked.
    func findThreads(token: String) async throws -> FindThreadsResult {
        var result = FindThreadsResult()
        store.prune(now: Date())
        do {
            // The list as it was when the button was pressed.
            let searches = store.searches
            for _ in 0..<min(ReplyLimits.searchesPerRun, searches.count) {
                let position = store.nextSearch % searches.count
                let search = searches[position]
                if XApi.threadQuery(search, minReplies: store.minReplies).utf16.count > ReplyLimits.maxQueryLength {
                    store.nextSearch = position + 1
                    result.error = "This search is too long for 𝕏: \(search.prefix(60))…"
                    continue
                }
                guard let posts = try await searchPosts(search, token: token) else {
                    result.isCapped = true
                    break
                }
                store.nextSearch = position + 1
                for post in posts { addPost(post) }
            }
            if try await !lookUpAuthors(token: token) { result.isCapped = true }
        } catch let error as XApiError {
            result.error = error.errorDescription
        } catch is ReplySaveError {
            throw ReplySaveError()
        } catch {
            result.error = "Couldn’t reach 𝕏’s API. Check the connection and try again."
        }
        applyAuthors(&result)
        try save()
        return result
    }

    /// Sends one request whose worst case fits under the cap; nil when it doesn't. The cost is on disk
    /// before it goes out, and is settled only when 𝕏 answers: after a timeout or a server error the
    /// worst case stays booked.
    private func readItems(_ request: URLRequest, itemMicros: Int, maxItems: Int) async throws -> [[String: Any]]? {
        guard let charge = store.reserve(itemMicros * maxItems, now: Date()) else { return nil }
        try save()
        let (status, body) = try await XApi.send(request)
        guard status < 400 else {
            if status < 500 {
                // Turned away, so nothing was read.
                store.settle(charge, micros: 0)
                try save()
            }
            throw XApiError(XApi.errorText(status: status, body: body), status: status)
        }
        let items = (body["data"] as? [Any] ?? []).compactMap { $0 as? [String: Any] }
        store.settle(charge, micros: itemMicros * items.count)
        try save()
        return items
    }

    /// 𝕏's guides call the parameter tweet.fields and its reference post.fields: the second is tried
    /// if the first is turned away.
    private func searchPosts(_ search: String, token: String) async throws -> [[String: Any]]? {
        let start = Date().addingTimeInterval(-Double(store.maxAgeHours) * ReplyLimits.hour)
        func request(_ fieldsName: String) -> URLRequest {
            XApi.get("/tweets/search/recent", [
                ("query", XApi.threadQuery(search, minReplies: store.minReplies)),
                ("max_results", String(ReplyLimits.postsPerSearch)),
                ("sort_order", "relevancy"),
                ("start_time", ReplyDate.string(start)),
                (fieldsName, "author_id,public_metrics,reply_settings"),
            ], token: token)
        }
        do {
            return try await readItems(
                request("tweet.fields"), itemMicros: ReplyLimits.postReadMicros, maxItems: ReplyLimits.postsPerSearch)
        } catch let error as XApiError
            where error.status == 400 && (error.errorDescription ?? "").contains("tweet.fields") {
            return try await readItems(
                request("post.fields"), itemMicros: ReplyLimits.postReadMicros, maxItems: ReplyLimits.postsPerSearch)
        }
    }

    private func addPost(_ post: [String: Any]) {
        guard let id = post["id"] as? String, let authorId = post["author_id"] as? String,
              ReplyText.isPostID(id), ReplyText.isPostID(authorId) else { return }
        // Only who the author chose can reply to the others.
        if let settings = post["reply_settings"] as? String, settings != "everyone" { return }
        let metrics = post["public_metrics"] as? [String: Any] ?? [:]
        let replies = ReplyText.count(metrics["reply_count"])
        let reposts = ReplyText.count(metrics["repost_count"]) ?? ReplyText.count(metrics["retweet_count"])
        let likes = ReplyText.count(metrics["like_count"])
        let views = ReplyText.count(metrics["impression_count"])
        guard (replies ?? 0) >= store.minReplies else { return }
        if let index = store.threads.firstIndex(where: { $0.id == id }) {
            store.threads[index].replies = replies
            store.threads[index].reposts = reposts
            store.threads[index].likes = likes
            store.threads[index].views = views
            return
        }
        store.threads.append(ReplyThread(
            id: id, handle: "", name: "", authorId: authorId, text: post["text"] as? String ?? "",
            foundAt: ReplyDate.string(Date()), replies: replies, reposts: reposts, likes: likes, views: views,
            authorCheck: .pending, reply: "", isEdited: false, clip: "", why: "", priority: 0, isSent: false,
            isManual: false, status: .open))
    }

    private func lookUpAuthors(token: String) async throws -> Bool {
        let pending = store.threads.filter { $0.authorCheck == .pending && $0.status == .open }
            .sorted { $0.engagement > $1.engagement }
        var ids: [String] = []
        for thread in pending where store.authors[thread.authorId] == nil && !ids.contains(thread.authorId) {
            ids.append(thread.authorId)
        }
        ids = Array(ids.prefix(ReplyLimits.authorsPerRun))
        guard !ids.isEmpty else { return true }
        let request = XApi.get(
            "/users", [("ids", ids.joined(separator: ",")), ("user.fields", "description")], token: token)
        guard let users = try await readItems(
            request, itemMicros: ReplyLimits.userReadMicros, maxItems: ids.count) else { return false }
        for user in users {
            let handle = ReplyText.normalizeHandle(user["username"] as? String ?? "")
            guard let id = user["id"] as? String, ReplyText.isPostID(id), !handle.isEmpty else { continue }
            let name = user["name"] as? String ?? ""
            store.authors[id] = CachedAuthor(
                handle: handle, name: name,
                isAutomated: ReplyText.looksAutomated(
                    handle: handle, name: name, description: user["description"] as? String ?? ""),
                checkedAt: ReplyDate.string(Date()))
        }
        return true
    }

    /// Fills in the authors already known.
    private func applyAuthors(_ result: inout FindThreadsResult) {
        for index in store.threads.indices {
            let thread = store.threads[index]
            guard thread.authorCheck == .pending, thread.status == .open,
                  let author = store.authors[thread.authorId] else { continue }
            store.threads[index].handle = author.handle
            store.threads[index].name = author.name
            store.threads[index].authorCheck = .ok
            if author.isAutomated { store.hideAutomated(author.handle) }
            if store.hiddenHandles.contains(author.handle.lowercased()) {
                store.threads[index].status = .skipped
                result.automated += 1
            } else {
                result.found += 1
            }
        }
    }
}
