// Checks the macOS edition's Replies data (XDeck/Replies/ReplyStore.swift) against the main cases of
// desktop/test/replies.test.ts, since both editions share replies.json. Run by ci.yml:
//   swiftc -parse-as-library XDeck/Replies/ReplyStore.swift .github/checks/replies.swift -o check && ./check
import Foundation

@main
struct ReplyChecks {
    static let now = ReplyDate.date("2026-12-28T23:00:00Z")!
    static var failures = 0

    static func check(_ isTrue: Bool, _ what: String) {
        print(isTrue ? "ok   \(what)" : "FAIL \(what)")
        if !isTrue { failures += 1 }
    }

    static func id(hoursAgo: Double, _ sequence: Int64 = 0) -> String {
        let milliseconds = Int64(now.timeIntervalSince1970 * 1000 - hoursAgo * 3_600_000)
        return String((milliseconds - 1_288_834_974_657) << 22 + sequence)
    }

    static func batch(_ threads: [[String: Any]]) -> String {
        String(data: try! JSONSerialization.data(withJSONObject: ["threads": threads]), encoding: .utf8)!
    }

    static func main() throws {
        spending()
        try file()
        pasting()
        byHand()
        text()
        accounts()
        print(failures == 0 ? "All good." : "\(failures) failed.")
        exit(failures == 0 ? 0 : 1)
    }

    static func spending() {
        var store = ReplyStore()
        check(store.capMicros == 5_000_000, "the limit starts at $5")
        var booked = 0
        while store.reserve(ReplyLimits.maxRunMicros, now: now) != nil { booked += ReplyLimits.maxRunMicros }
        check(booked <= 5_000_000 && booked > 4_800_000, "never books more than the limit")
        store = ReplyStore()
        store.capDollars = 0.5
        check(store.reserve(500_001, now: now) == nil, "a lower limit holds")
        let charge = store.reserve(400_000, now: now)
        check(charge != nil && store.remainingMicros(now: now) == 100_000, "what's left goes down")
        if let charge { store.settle(charge, micros: 15_000) }
        check(store.spentMicros(now: now) == 15_000, "a charge settles")
        check(store.spentMicros(now: now.addingTimeInterval(31 * ReplyLimits.day)) == 0, "a charge is forgotten after 31 days")
        store.capDollars = 0
        check(store.reserve(1, now: now) == nil, "a limit of 0 turns off anything paid")
        _ = store.importBatch(#"{"searches":["a"],"capDollars":900}"#, now: now)
        check(store.capDollars == 0, "a batch can't change the limit")
        check(ReplyText.cap(2.499) == 2.49 && ReplyText.cap(0.29) == 0.29 && ReplyText.cap(-1) == nil
            && ReplyText.cap(.nan) == nil && ReplyText.cap(1e9) == 1000, "limits are read in dollars and cents")
    }

    static func file() throws {
        var store = ReplyStore()
        _ = store.importBatch(batch([["url": "https://x.com/ana/status/\(id(hoursAgo: 3))", "reply": "Hi", "replies": 4]]), now: now)
        _ = store.addPost("A post", now: now)
        _ = store.reserve(5000, now: now)
        store.capDollars = 2.49
        check(try ReplyStore.parse(store.serialized()) == store, "replies.json comes back the same")
        check(try ReplyStore.parse(nil) == ReplyStore(), "starts empty without a file")
        for bad in ["", "{", "[]", #"{"version":2,"charges":[],"threads":[]}"#, #"{"version":1,"threads":[]}"#,
                    #"{"version":1,"threads":[],"charges":[{"at":"yesterday","micros":5}]}"#] {
            check((try? ReplyStore.parse(Data(bad.utf8))) == nil, "refuses \(bad)")
        }
        // As the Windows and Linux edition writes it.
        let theirs = """
            {"version":1,"searches":["tea"],"nextSearch":0,"minReplies":20,"maxAgeHours":48,"criteria":"","account":"",
             "clientId":"","threads":[{"id":"\(id(hoursAgo: 1))","handle":"ana","name":"Ana","authorId":"","text":"Hello",
             "foundAt":"2026-12-28T22:00:00.000Z","replies":4,"reposts":null,"likes":null,"views":null,"authorCheck":"ok",
             "reply":"Hi","isEdited":false,"clip":"","why":"","priority":0,"isSent":false,"isManual":false,"status":"open"}],
             "posts":[],"hiddenHandles":[],"authors":{},"charges":[{"at":"2026-12-28T22:00:00.000Z","micros":5000}],"capDollars":3}
            """
        let read = try ReplyStore.parse(Data(theirs.utf8))
        check(read.chosenThreads(now: now).map(\.reply) == ["Hi"] && read.spentMicros(now: now) == 5000
            && read.capDollars == 3, "reads the other edition's file")

        store = ReplyStore()
        _ = store.addThread(url: "https://x.com/Ana/status/\(id(hoursAgo: 1))", reply: "Hi", now: now)
        let good = (1...5).map { "0000000\($0)-a.png" }
        store.threads[0].files = ["/etc/passwd", "../a.png"] + good
        check(try ReplyStore.parse(store.serialized()).threads[0].files == Array(good.prefix(4)),
              "keeps up to four files, and no paths")
        let name = ReplyFiles.storedName("Jefe: épico/2.MP4")
        check(name.hasSuffix("-Jefe- épico-2.mp4") && ReplyFiles.isStoredName(name), "names the copies safely")
        store.threads[0].status = .posted
        store.hideAutomated("Ana")
        check(store.finishedThreads.count == 1 && store.chosenThreads(now: now).isEmpty, "lists what's finished")
        store.putBack(store.threads[0].id)
        check(store.finishedThreads.isEmpty && store.hiddenHandles.isEmpty
            && store.chosenThreads(now: now.addingTimeInterval(100 * ReplyLimits.hour)).count == 1, "puts it back")
        _ = store.addPost("Sent", now: now)
        store.posts[0].status = .posted
        store.posts[0].wasSent = true
        store.putBack(store.posts[0].id)
        check(store.posts[0].status == .unknown, "never lets a published post go out again")
    }

    static func pasting() {
        var store = ReplyStore()
        let first: [String: Any] = ["url": "https://x.com/quiet/status/\(id(hoursAgo: 1, 1))", "reply": "First", "replies": 2]
        let second: [String: Any] = ["url": "https://twitter.com/busy/status/\(id(hoursAgo: 1, 2))?s=20", "reply": "Second", "replies": 900]
        let result = store.importBatch("Here.\n\n```json\n\(batch([first, second]))\n```\nTell me.", now: now)
        check(result?.added == 2 && store.chosenThreads(now: now).map(\.handle) == ["quiet", "busy"], "keeps a batch's order")
        let bad = store.importBatch(batch([
            ["url": "https://evil.example/ana/status/1", "reply": "x"], ["url": "javascript:alert(1)", "reply": "x"],
            ["url": "https://x.com.evil.example/a/status/1", "reply": "x"], ["url": "https://x.com/ana/status/5"],
        ]), now: now)
        check(bad?.added == 0 && bad?.ignored == 4, "only takes posts on X, with a reply")
        check(store.importBatch("hello", now: now) == nil, "says when there's no batch")
        check(store.agedCount(now: now.addingTimeInterval(48 * ReplyLimits.hour)) == 2, "sets old threads aside")
        _ = store.importBatch(batch([["url": "https://x.com/Robo/status/\(id(hoursAgo: 1, 3))", "automated": true, "reply": "x"]]), now: now)
        let robot = store.importBatch(batch([["url": "https://x.com/robo/status/\(id(hoursAgo: 1, 4))", "reply": "x"]]), now: now)
        check(robot?.automated == 1, "leaves automated accounts out for good")

        store = ReplyStore()
        _ = store.importBatch(batch([first, second]), now: now)
        for index in store.threads.indices { store.threads[index].reply = "" }
        let copied = store.exportThreads(now: now) ?? ""
        _ = store.importBatch(copied, now: now)
        check(store.foundThreads(now: now).count == 2, "pasting the copied text changes nothing")
        _ = store.importBatch(batch([second]), now: now)
        check(store.chosenThreads(now: now).map(\.handle) == ["busy"] && store.foundThreads(now: now).isEmpty,
              "drops what wasn't chosen")
    }

    static func accounts() {
        let both = [
            ReplyAccount(key: "game", handle: "AsteroidPong", fallbackName: "game"),
            ReplyAccount(key: "", handle: "noamxdan", fallbackName: "Default"),
        ]
        check(ReplyAccounts.main(nil, in: both) == nil, "asks for the main account instead of guessing it")
        check(ReplyAccounts.main(nil, in: [both[0]])?.key == "game", "takes the only account")
        check(ReplyAccounts.account(of: nil, main: "", in: both)?.name == "@noamxdan", "uses the main account")
        check(ReplyAccounts.account(of: "game", main: "", in: both)?.key == "game", "one draft can use another")
        let opened = now.addingTimeInterval(-3600)
        let mine = "https://x.com/noamxdan/status/\(id(hoursAgo: 0.5))"
        check(PostedReply.find(in: ["https://x.com/ana/status/\(id(hoursAgo: 0))", mine], by: "NoamXDan", since: opened)?
            .absoluteString == mine, "finds the new post by that account")
        check(PostedReply.find(in: ["https://x.com/noamxdan/status/\(id(hoursAgo: 2))"], by: "noamxdan", since: opened) == nil,
              "ignores older posts")
        let old = #"{"version":1,"charges":[],"threads":[],"account":"game"}"#
        check((try? ReplyStore.parse(Data(old.utf8)))?.mainAccount == nil, "forgets the last account used before 1.18")
    }

    static func byHand() {
        var store = ReplyStore()
        let old = "https://x.com/mine/status/\(id(hoursAgo: 24 * 200))"
        check(store.addThread(url: old, reply: "", now: now), "adds a thread by its link")
        _ = store.addThread(url: old, reply: "", now: now, saying: "Show me your game")
        check(store.threads.map(\.text) == ["Show me your game"], "keeps what the post says")
        check(!store.addThread(url: "https://example.com/mine/status/1", reply: "x", now: now), "refuses another link")
        store.prune(now: now.addingTimeInterval(90 * ReplyLimits.day))
        check(store.chosenThreads(now: now).map(\.handle) == ["mine"], "keeps it whatever its age")
        let copied = store.exportThreads(now: now) ?? ""
        check(copied.contains("\"picked\" : true") && copied.contains("x.com/mine/"), "hands it to Claude without a reply")
        _ = store.importBatch(batch([["url": old, "reply": "From Claude"]]), now: now)
        check(store.chosenThreads(now: now).first?.reply == "From Claude", "takes the reply it was missing")
        check(store.exportThreads(now: now) == nil, "has nothing else to hand over")
        _ = store.addThread(url: old, reply: "Typed here", now: now)
        _ = store.importBatch(batch([["url": old, "reply": "Again"]]), now: now)
        check(store.chosenThreads(now: now).first?.reply == "Typed here", "keeps what was typed")
        check(store.addPost("My post", now: now) && !store.addPost(" My post ", now: now), "adds a post once")
    }

    static func text() {
        for link in ["see https://example.com", "Read it: example.com", "(blog.example.com/x)"] {
            check(ReplyText.hasLink(link), "sees the link in \(link)")
        }
        for plain in ["Chapter 10 is out. New hero!", "v1.1 with @someone", "Wait... what?", "$0.99, no ads"] {
            check(!ReplyText.hasLink(plain), "sees no link in \(plain)")
        }
        check(["hola", "👾", "👩‍👩‍👧", "日本", "ver https://example.com/una/pagina/larga"].map(ReplyText.postLength) == [4, 2, 2, 4, 27],
              "counts like X")
        check(ReplyText.dollars(155_000) == "$0.16" && ReplyText.price(15_000) == "$0.015" && ReplyText.price(200_000) == "$0.20",
              "writes amounts")
        check([999, 1000, 9_960, 999_600, 3_400_000].map(ReplyText.shortCount) == ["999", "1K", "10K", "1M", "3.4M"], "shortens numbers")
        let url = ReplyText.intentURL(text: "Hi & bye?\n#tea +1 🍵", inReplyTo: "123")
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        check(items.first { $0.name == "text" }?.value == "Hi & bye?\n#tea +1 🍵"
            && items.first { $0.name == "in_reply_to" }?.value == "123", "opens X's window with the text")
        check(ReplyText.looksAutomated(handle: "WeatherBot", name: "", description: "")
            && ReplyText.looksAutomated(handle: "a", name: "A", description: "Automated by @maker")
            && !ReplyText.looksAutomated(handle: "annabotha", name: "Anna Botha", description: "Not a bot."), "tells automated accounts")
    }
}
