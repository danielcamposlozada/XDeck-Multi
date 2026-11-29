import Foundation

enum AppConfigError: Error {
    case failedToReadFile
    case failedToCreateConfigFile
    case failedToWriteConfigFile
}

struct AppConfig: Decodable {
    static let sideHeaderWidth: CGFloat = 68
    static let defaultWindowWidth: CGFloat = 1280
    static let defaultWindowHeight: CGFloat = 900

    var columnWidth: Int?
    var columns: [Column]

    struct Column: Codable, Identifiable, Equatable {
        enum ColumnType: String, Codable, CaseIterable {
            case forYou
            case following
            case notifications
            case profile
            case search
            case custom
        }

        /// Identifies the column while the app runs, so adding, removing or reordering columns
        /// keeps every other column's web view (and its scroll position) as it is. Not saved.
        var id = UUID()
        var type: ColumnType
        var url: String?
        /// Optional name of the 𝕏 account this column belongs to. Columns with the same name share
        /// one login session; columns without a name use the default session.
        var account: String?
        /// Optional name the user gave the column (Rename…), shown instead of the default one.
        /// Never blank: a blank or whitespace-only title counts as none and isn't saved.
        var title: String? {
            didSet { title = Self.normalizedTitle(title) }
        }

        private enum CodingKeys: String, CodingKey {
            case type, url, account, title
        }

        init(type: ColumnType, url: String? = nil, account: String? = nil, title: String? = nil) {
            self.type = type
            self.url = url
            self.account = account
            self.title = Self.normalizedTitle(title)
        }

        init(from decoder: Decoder) throws {
            let container = try decoder.container(keyedBy: CodingKeys.self)
            type = try container.decode(ColumnType.self, forKey: .type)
            url = try container.decodeIfPresent(String.self, forKey: .url)
            account = try container.decodeIfPresent(String.self, forKey: .account)
            // Older settings.json files have no title; a title of another type is ignored too.
            title = Self.normalizedTitle(try? container.decodeIfPresent(String.self, forKey: .title))
        }

        func encode(to encoder: Encoder) throws {
            var container = encoder.container(keyedBy: CodingKeys.self)
            try container.encode(type, forKey: .type)
            try container.encodeIfPresent(url, forKey: .url)
            try container.encodeIfPresent(account, forKey: .account)
            try container.encodeIfPresent(Self.normalizedTitle(title), forKey: .title)
        }

        /// The title trimmed, or nil when nothing is left.
        static func normalizedTitle(_ title: String?) -> String? {
            guard let trimmed = title?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty
            else { return nil }
            return trimmed
        }

        /// Key of the login session this column uses ("" is the default session).
        /// Case-insensitive, so "Work" and "work" open the same session.
        var accountKey: String {
            account?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() ?? ""
        }

        var isXColumn: Bool {
            switch type {
            case .following, .forYou, .notifications, .profile, .search:
                return true
            case .custom:
                if let url = url.flatMap({ URL(string: $0)}), ["x.com", "twitter.com"].contains(url.host()) {
                    return true
                }
                return false
            }
        }
    }

    /// The login sessions the 𝕏 columns need, in order of first appearance.
    /// Without any 𝕏 column it's just the default session, as before accounts existed.
    var accountKeys: [String] {
        var keys: [String] = []
        for column in columns where column.isXColumn && !keys.contains(column.accountKey) {
            keys.append(column.accountKey)
        }
        return keys.isEmpty ? [""] : keys
    }

    /// Colors of the account dots, in order of use. Deliberately without 𝕏's blue (#1D9BF0),
    /// which marks the active column.
    static let accountPalette = ["#F91880", "#7856FF", "#00BA7C", "#FFAD1F", "#FF7A00", "#00B8D4"]

    /// The color of each account key ("" is the default session), assigned from `accountPalette` in
    /// order of first appearance in `columns`, cycling. Empty when the columns use a single account,
    /// since then there's nothing to tell apart.
    static func accountColors(for columns: [Column]) -> [String: String] {
        var keys: [String] = []
        for column in columns where !keys.contains(column.accountKey) {
            keys.append(column.accountKey)
        }
        guard keys.count > 1 else { return [:] }
        var colors: [String: String] = [:]
        for (index, key) in keys.enumerated() {
            colors[key] = accountPalette[index % accountPalette.count]
        }
        return colors
    }

    static let configDirectoryUrl = FileManager.default.homeDirectoryForCurrentUser.appending(components: ".config", "XDeckMulti")
    private static let configFileUrl = configDirectoryUrl.appending(path: "settings.json")
    private static let configSchemaFileUrl = configDirectoryUrl.appending(path: "schema.json")
    private static func createConfigFileIfNotExist() throws {
        try FileManager.default.createDirectory(at: configDirectoryUrl, withIntermediateDirectories: true)

        // Create settings.json if not exists
        if !FileManager.default.fileExists(atPath: configFileUrl.path()) {
            guard let initialConfigFile = Bundle.main.path(forResource: "settings", ofType: "json"),
                let initialConfigData = try? Data(contentsOf: URL(filePath: initialConfigFile))
            else { throw AppConfigError.failedToReadFile }
            let isSucceededCreatingConfigFile = FileManager.default.createFile(
                atPath: configFileUrl.path(), contents: initialConfigData)
            guard isSucceededCreatingConfigFile else {
                throw AppConfigError.failedToCreateConfigFile
            }
        }

        // Create or Update schema.json
        guard let schemaFile = Bundle.main.path(forResource: "schema", ofType: "json"),
              let schemaData = try? Data(contentsOf: URL(filePath: schemaFile))
        else { throw AppConfigError.failedToReadFile }
        let isSucceededCreatingSchemaFile = FileManager.default.createFile(
            atPath: configSchemaFileUrl.path(), contents: schemaData)
        guard isSucceededCreatingSchemaFile else {
            throw AppConfigError.failedToCreateConfigFile
        }
    }

    /// Writes `columns` to settings.json, keeping the file's other settings as they are.
    static func saveColumns(_ columns: [Column]) throws {
        var root: [String: Any] = [:]
        if let data = FileManager.default.contents(atPath: configFileUrl.path()),
           let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            root = object
        }
        if root["$schema"] == nil {
            root["$schema"] = "./schema.json"
        }
        root["columns"] = try JSONSerialization.jsonObject(with: JSONEncoder().encode(columns))
        let data = try JSONSerialization.data(
            withJSONObject: root, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
        do {
            try data.write(to: configFileUrl, options: .atomic)
        } catch {
            throw AppConfigError.failedToWriteConfigFile
        }
    }

    static func loadConfig() -> AppConfig? {
        do {
            try createConfigFileIfNotExist()
            guard let loadedData = FileManager.default.contents(atPath: configFileUrl.path()) else { throw AppConfigError.failedToReadFile }
            return try JSONDecoder().decode(AppConfig.self, from: loadedData)
        } catch {
            print(error.localizedDescription.debugDescription)
            return nil
        }
    }
}
