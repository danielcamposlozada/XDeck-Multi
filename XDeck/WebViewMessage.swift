import Foundation

struct WebViewMessage: Decodable {
    var type: MessageType
    var body: String

    enum MessageType: String, Decodable {
        case userName
        case avatar
        case themeColor
        case mediaOverlay
        case downloadVideo
    }
}

/// The unread count 𝕏 puts at the start of its page titles (notifications plus messages):
/// "(3) Home / X", or "(20+) Notifications / X" past 20.
struct UnreadCount: Equatable {
    var count: Int
    var plus: Bool

    /// What the pill and the Dock show: "3", "20+".
    var label: String { plus ? "\(count)+" : "\(count)" }

    /// The count at the start of `title`, or nil when there is none.
    static func parse(_ title: String?) -> UnreadCount? {
        guard let title, title.hasPrefix("("), let close = title.firstIndex(of: ")") else { return nil }
        var digits = title[title.index(after: title.startIndex)..<close]
        let plus = digits.hasSuffix("+")
        if plus { digits = digits.dropLast() }
        let rest = title[title.index(after: close)...]
        guard !digits.isEmpty, digits.allSatisfy({ ("0"..."9").contains($0) }),
              let space = rest.first, space.isWhitespace, let count = Int(digits) else { return nil }
        return UnreadCount(count: count, plus: plus)
    }

    /// The Dock's badge for the counts of every account: their sum, with "+" if any has one;
    /// nil when there's nothing unread.
    static func badge(for counts: [UnreadCount]) -> String? {
        let total = counts.reduce(0) { $0 + $1.count }
        guard total > 0 else { return nil }
        return UnreadCount(count: total, plus: counts.contains { $0.plus && $0.count > 0 }).label
    }
}
