import Foundation
import Security

/// An account connected to publish as (OAuth 2.0).
struct AccountTokens: Codable, Equatable {
    var handle: String
    var accessToken: String
    var refreshToken: String
    var expiresAt: Date
}

/// What the Replies sheet keeps secret, in the Keychain: 𝕏's Bearer Token, for searches, and each
/// connected account's tokens, for publishing. None of it goes to replies.json, settings.json or the
/// log. (The Windows and Linux edition: desktop/src/main/secrets.ts.)
struct ReplySecrets: Codable, Equatable {
    var bearerToken: String?
    /// By account key.
    var accounts: [String: AccountTokens] = [:]

    private static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "XDeck Multi – 𝕏 API",
        kSecAttrAccount as String: "replies",
    ]

    /// Without a saved item, or if the user doesn't let the app read it, there are none.
    static func load() -> ReplySecrets {
        var query = Self.query
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let data = item as? Data,
              let secrets = try? JSONDecoder().decode(ReplySecrets.self, from: data) else { return ReplySecrets() }
        return secrets
    }

    /// False when the Keychain didn't take them, so they last only until the app quits.
    func save() -> Bool {
        guard let data = try? JSONEncoder().encode(self) else { return false }
        let status = SecItemUpdate(
            Self.query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        if status == errSecSuccess { return true }
        guard status == errSecItemNotFound else { return false }
        var item = Self.query
        item[kSecValueData as String] = data
        item[kSecAttrLabel as String] = "XDeck Multi: 𝕏 API"
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }
}
