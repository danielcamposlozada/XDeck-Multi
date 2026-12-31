import CryptoKit
import Foundation

// Publishing the user's own posts with 𝕏's API, one press at a time, as an account the user connected
// (OAuth 2.0 with PKCE; the app holds no client secret). The Windows and Linux edition does the same in
// desktop/src/main/xpost.ts.
//
// Only new posts. A reply never goes through here: 𝕏's API turns away replies to people who didn't
// mention the account, and its rules ask for approval before AI-written replies go out by API. Those
// open in 𝕏's own window instead (`replyIntentURL`).

/// A request to connect an account, until 𝕏 answers it.
struct XAuthorization {
    /// The callback address to register in 𝕏's developer console. Nothing listens there: the app's
    /// window stops at it.
    static let callbackURL = "http://127.0.0.1:8917/callback"

    let url: URL
    let state: String
    let verifier: String

    init(clientID: String) {
        state = Self.random(24)
        verifier = Self.random(48)
        let challenge = Self.base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
        url = URL(string: "https://x.com/i/oauth2/authorize?" + XApi.form([
            ("response_type", "code"), ("client_id", clientID), ("redirect_uri", Self.callbackURL),
            ("scope", "tweet.read tweet.write users.read offline.access"), ("state", state),
            ("code_challenge", challenge), ("code_challenge_method", "S256"),
        ]))!
    }

    static func isCallback(_ url: URL) -> Bool {
        url.absoluteString == callbackURL || url.absoluteString.hasPrefix(callbackURL + "?")
    }

    /// The code 𝕏 sent back; throws when the user said no or the answer isn't to this request.
    func code(from url: URL) throws -> String {
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        guard items.first(where: { $0.name == "state" })?.value == state,
              let code = items.first(where: { $0.name == "code" })?.value, !code.isEmpty else {
            throw XApiError("The account wasn’t connected.")
        }
        return code
    }

    private static func random(_ count: Int) -> String {
        var generator = SystemRandomNumberGenerator()
        return base64URL(Data((0..<count).map { _ in UInt8.random(in: .min ... .max, using: &generator) }))
    }

    private static func base64URL(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}

extension ReplyTray {
    private func requestTokens(_ fields: [(String, String)], handle: String) async throws -> AccountTokens {
        var request = URLRequest(url: URL(string: "\(XApi.base)/oauth2/token")!)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data(XApi.form(fields).utf8)
        let (status, body) = try await XApi.send(request)
        guard status == 200, let access = body["access_token"] as? String,
              let refresh = body["refresh_token"] as? String else {
            throw XApiError("𝕏 didn’t accept the connection. Connect the account again.")
        }
        let lifetime = (body["expires_in"] as? NSNumber)?.doubleValue ?? 0
        return AccountTokens(
            handle: handle, accessToken: access, refreshToken: refresh, expiresAt: Date().addingTimeInterval(lifetime))
    }

    /// Turns the code into tokens and asks 𝕏 whose they are.
    func finishAuthorization(_ authorization: XAuthorization, clientID: String, callback: URL) async throws -> AccountTokens {
        let code = try authorization.code(from: callback)
        guard store.reserve(ReplyLimits.userReadMicros, now: Date()) != nil else {
            throw XApiError("The spending limit leaves no room to check the account.")
        }
        try save()
        var tokens = try await requestTokens([
            ("grant_type", "authorization_code"), ("code", code), ("client_id", clientID),
            ("redirect_uri", XAuthorization.callbackURL), ("code_verifier", authorization.verifier),
        ], handle: "")
        let (status, body) = try await XApi.send(XApi.get("/users/me", [], token: tokens.accessToken))
        let user = body["data"] as? [String: Any]
        tokens.handle = ReplyText.normalizeHandle(user?["username"] as? String ?? "")
        guard status == 200, !tokens.handle.isEmpty else {
            throw XApiError("Couldn’t tell which account was connected.")
        }
        return tokens
    }

    /// Publishes one post. It's marked as being sent, with its cost booked, before the request goes
    /// out. If the answer never comes it stays `unknown` and can't be sent again from here, so nothing
    /// is posted twice.
    func publish(postID: String, accountKey: String) async throws {
        guard let post = store.posts.first(where: { $0.id == postID }), post.status == .open, post.clip.isEmpty,
              post.files?.isEmpty != false,
              !post.text.isEmpty, var tokens = secrets.accounts[accountKey] else { return }
        if tokens.expiresAt < Date().addingTimeInterval(60) {
            tokens = try await requestTokens([
                ("grant_type", "refresh_token"), ("refresh_token", tokens.refreshToken), ("client_id", store.clientId),
            ], handle: tokens.handle)
            // 𝕏 takes each refresh token once.
            secrets.accounts[accountKey] = tokens
            _ = secrets.save()
        }
        guard let charge = store.reserve(post.costMicros, now: Date()) else {
            throw XApiError("This post would go over the spending limit. Post it from 𝕏’s window, which is free.")
        }
        setStatus(.unknown, ofPost: postID)
        try save()

        var request = URLRequest(url: URL(string: "\(XApi.base)/tweets")!)
        request.httpMethod = "POST"
        request.setValue("Bearer \(tokens.accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["text": post.text])
        let status: Int
        let body: [String: Any]
        do {
            (status, body) = try await XApi.send(request)
        } catch {
            throw XApiError("𝕏 didn’t answer, so the post may be up. Look at your profile before posting it again.")
        }
        switch status {
        case 200, 201:
            setStatus(.posted, ofPost: postID)
            try save()
        case 400..<500:
            // Turned away: nothing was posted.
            setStatus(.open, ofPost: postID)
            store.settle(charge, micros: 0)
            try save()
            switch status {
            case 401: throw XApiError("𝕏 no longer accepts this connection. Connect the account again.")
            case 402: throw XApiError(XApi.errorText(status: 402, body: body))
            default:
                let detail = (body["detail"] as? String).map { " \($0.prefix(200))" } ?? ""
                throw XApiError("𝕏 didn’t take the post (\(status)).\(detail)")
            }
        default:
            throw XApiError("𝕏 had an error, so the post may be up. Look at your profile before posting it again.")
        }
    }

    private func setStatus(_ status: OwnPost.Status, ofPost id: String) {
        guard let index = store.posts.firstIndex(where: { $0.id == id }) else { return }
        store.posts[index].status = status
        store.posts[index].wasSent = status == .open ? nil : true
    }
}
