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

        /// How wide a column is (`width` in settings.json): a width of its own, set by dragging the edge
        /// between columns, or one of the older narrow/normal/wide shares. Normal is no `width` at all.
        enum Width: Equatable {
            case normal, narrow, wide
            /// Points at 100% zoom, without the side header; always within `range`.
            case points(CGFloat)

            /// The widths a column can be given by dragging, at 100% zoom.
            static let range: ClosedRange<CGFloat> = 240...900

            static func clamped(_ points: CGFloat) -> CGFloat {
                min(max(points, range.lowerBound), range.upperBound)
            }

            /// A width of its own, kept within `range`.
            static func fixed(_ points: CGFloat) -> Width { .points(clamped(points)) }

            /// Its share of the width: a fixed columnWidth times this, or this many parts of what the
            /// window has left. A column with a width of its own takes no share.
            var weight: CGFloat {
                switch self {
                case .narrow: return 0.75
                case .normal: return 1
                case .wide: return 1.5
                case .points: return 0
                }
            }

            /// The column's own width, if it has one.
            var points: CGFloat? {
                if case .points(let points) = self { return points }
                return nil
            }

            /// The older names, still read from settings.json.
            init?(name: String) {
                switch name {
                case "narrow": self = .narrow
                case "normal": self = .normal
                case "wide": self = .wide
                default: return nil
                }
            }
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
        /// The column's width (dragging its right edge, or Width in the title bar's menu). Normal isn't saved.
        var width: Width = .normal
        /// How often the column reloads on its own (Auto Refresh in the title bar's menu); nil is never.
        var refresh: Refresh?

        /// The intervals Auto Refresh offers, in minutes (`refresh` in settings.json).
        enum Refresh: Int, CaseIterable {
            case everyMinute = 1
            case every5Minutes = 5
            case every15Minutes = 15

            var interval: TimeInterval { TimeInterval(rawValue * 60) }

            /// The menu item.
            var title: String {
                self == .everyMinute ? "Every Minute" : "Every \(rawValue) Minutes"
            }

            /// Added to the title bar's tooltip.
            var tooltip: String {
                self == .everyMinute ? "Refreshes every minute." : "Refreshes every \(rawValue) minutes."
            }
        }

        private enum CodingKeys: String, CodingKey {
            case type, url, account, title, width, refresh
        }

        init(
            type: ColumnType, url: String? = nil, account: String? = nil, title: String? = nil,
            width: Width = .normal, refresh: Refresh? = nil
        ) {
            self.type = type
            self.url = url
            self.account = account
            self.title = Self.normalizedTitle(title)
            self.width = width
            self.refresh = refresh
        }

        init(from decoder: Decoder) throws {
            let container = try decoder.container(keyedBy: CodingKeys.self)
            type = try container.decode(ColumnType.self, forKey: .type)
            url = try container.decodeIfPresent(String.self, forKey: .url)
            account = try container.decodeIfPresent(String.self, forKey: .account)
            // Older settings.json files have no title; a title of another type is ignored too.
            title = Self.normalizedTitle(try? container.decodeIfPresent(String.self, forKey: .title))
            // A number is a width of its own (kept within range); older files have narrow, normal or
            // wide, or no width at all. Anything else counts as normal.
            if let points = try? container.decodeIfPresent(Double.self, forKey: .width), points.isFinite {
                width = .fixed(CGFloat(points))
            } else {
                width = (try? container.decodeIfPresent(String.self, forKey: .width))
                    .flatMap(Width.init(name:)) ?? .normal
            }
            // Only 1, 5 or 15; anything else counts as no auto refresh.
            refresh = (try? container.decodeIfPresent(Int.self, forKey: .refresh)).flatMap(Refresh.init(rawValue:))
        }

        func encode(to encoder: Encoder) throws {
            var container = encoder.container(keyedBy: CodingKeys.self)
            try container.encode(type, forKey: .type)
            try container.encodeIfPresent(url, forKey: .url)
            try container.encodeIfPresent(account, forKey: .account)
            try container.encodeIfPresent(Self.normalizedTitle(title), forKey: .title)
            switch width {
            case .normal: break
            case .narrow: try container.encode("narrow", forKey: .width)
            case .wide: try container.encode("wide", forKey: .width)
            case .points(let points):
                // Whole points are written as integers (dragging always gives whole points).
                if points == points.rounded() {
                    try container.encode(Int(points), forKey: .width)
                } else {
                    try container.encode(Double(points), forKey: .width)
                }
            }
            try container.encodeIfPresent(refresh?.rawValue, forKey: .refresh)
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

    /// Each column's width before zoom, without the side header 𝕏's navigation adds to some.
    /// A column with a width of its own gets it. The others get the base width: with a fixed
    /// `columnWidth` it's that times the column's weight; without one, they share what's left of
    /// `availableWidth` (the window's width less the side headers) after the columns with a width of
    /// their own, in proportion to their weights, but no less than 240 each when wide columns crowd them. A single column without a fixed `columnWidth` fills
    /// the window whatever its width.
    static func baseColumnWidths(
        for columns: [Column], columnWidth: CGFloat?, availableWidth: CGFloat
    ) -> [CGFloat] {
        if let columnWidth {
            return columns.map { $0.width.points ?? columnWidth * $0.width.weight }
        }
        if columns.count == 1 {
            return [availableWidth]
        }
        let ownWidths = columns.reduce(CGFloat(0)) { $0 + ($1.width.points ?? 0) }
        let totalWeight = columns.reduce(CGFloat(0)) { $0 + $1.width.weight }
        guard totalWeight > 0 else { return columns.map { $0.width.points ?? 0 } }
        let shared = (availableWidth - ownWidths) / totalWeight
        // What each would get if every column shared the window (a column with its own width
        // counting as 1). The shared columns never drop below 240 because of wide columns, unless
        // even an equal share is narrower than that. Same rule as the Windows and Linux layout.
        let allShared = availableWidth / columns.reduce(CGFloat(0)) { $0 + ($1.width.points == nil ? $1.width.weight : 1) }
        let unit = max(shared, min(Column.Width.range.lowerBound, allShared))
        return columns.map { $0.width.points ?? unit * $0.width.weight }
    }

    /// The width the column at `index` would get without a `width` of its own (Reset Width), the
    /// other columns staying as they are.
    static func defaultColumnWidth(
        at index: Int, in columns: [Column], columnWidth: CGFloat?, availableWidth: CGFloat
    ) -> CGFloat {
        guard columns.indices.contains(index) else { return 0 }
        var columns = columns
        columns[index].width = .normal
        return baseColumnWidths(for: columns, columnWidth: columnWidth, availableWidth: availableWidth)[index]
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
