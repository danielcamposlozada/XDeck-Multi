import SwiftUI

/// The toolbar's Replies sheet: the threads to answer, each with its reply, and the user's own posts;
/// then, folded, the two optional parts: writing with Claude and 𝕏's API. (The Windows and Linux edition: #replies-dialog in
/// desktop/src/renderer/.)
struct RepliesSheet: View {
    @ObservedObject var tray: ReplyTray
    let accounts: [ReplyAccount]

    @Environment(\.dismiss) private var dismiss
    @Environment(\.deckTypography) private var typography
    @AppStorage("repliesClaudeOpen") private var isClaudeOpen = false
    @AppStorage("repliesApiOpen") private var isApiOpen = false
    @State private var isAddOpen = false
    @State private var isFinishedOpen = false
    @State private var newURL = ""
    @State private var newText = ""
    @State private var addError: String? = nil
    @State private var bearerToken = ""
    @State private var clientID = ""
    @State private var searches = ""
    // Text rather than numbers: a number field keeps what's typed to itself until it loses the focus,
    // and pressing a button doesn't take it away.
    @State private var maxAgeHours = ""
    @State private var minReplies = ""
    @State private var cap = ""
    @State private var criteria = ""

    private var mainAccount: ReplyAccount? { ReplyAccounts.main(tray.store.mainAccount, in: accounts) }
    /// Connect Account is about the main one.
    private var accountKey: String { mainAccount?.key ?? accounts.first?.key ?? "" }
    private static var height: CGFloat { min(760, (NSScreen.main?.visibleFrame.height ?? 840) - 80) }
    private var connectedAs: String? { tray.secrets.accounts[accountKey]?.handle }
    private var caption: Font { typography.text(size: 11, fallback: .caption) }

    var body: some View {
        ZStack {
            if let composer = tray.composer {
                ReplyComposerPane(
                    composer: composer, onBack: { tray.closeComposer() }, onPosted: { tray.confirmPosted() })
            } else {
                list
            }
        }
        .frame(width: 720, height: Self.height)
        .interactiveDismissDisabled(tray.composer != nil)
        .onAppear {
            AccountPhotos.shared.want(accounts.compactMap(\.handle))
            tray.loadSecrets()
            loadFields()
            isAddOpen = !tray.isBroken && tray.count == 0
        }
        .onDisappear {
            applySettings()
            tray.closeComposer()
        }
    }

    private var list: some View {
        VStack(spacing: 0) {
            ScrollView(.vertical) {
                VStack(alignment: .leading, spacing: 12) {
                    header
                    if isAddOpen { addForm.modifier(ReplyCardFrame()) }
                    emptyNote
                    postCards
                    threadCards
                    finishedPart
                    let aged = tray.store.agedCount(now: Date())
                    if aged > 0 {
                        Text("\(aged) set aside for being older than \(tray.store.maxAgeHours) hours.")
                            .font(caption).foregroundColor(.secondary)
                    }
                    Divider().padding(.vertical, 4)
                    // Both are optional: the drafts above work without them.
                    DisclosureGroup(isExpanded: $isClaudeOpen) {
                        claudePart.padding(.top, 8)
                    } label: {
                        optionalLabel("Write with Claude")
                    }
                    DisclosureGroup(isExpanded: $isApiOpen) {
                        apiPart.padding(.top, 8)
                    } label: {
                        optionalLabel("Find threads and publish with 𝕏’s API")
                    }
                }
                .padding(20)
            }
            Divider()
            HStack {
                if let message = tray.message {
                    Text(message.text)
                        .font(caption)
                        .foregroundColor(message.isError ? .red : .secondary)
                        .fixedSize(horizontal: false, vertical: true)
                    if message.canUndo {
                        Button("Undo") { tray.undoFinish() }.skinButton(.secondary)
                    }
                }
                Spacer()
                Button("Close") { dismiss() }
                    .keyboardShortcut(.cancelAction)
                    .skinButton(.secondary)
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                SkinHeading("Drafts", size: 17, fallback: .title2.bold())
                Spacer()
                if let mainAccount {
                    MainAccountPicker(accounts: accounts, main: mainAccount) { tray.setMainAccount($0) }
                }
            }
            if mainAccount == nil, !accounts.isEmpty, !tray.isBroken {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Which account do you usually post from?")
                        .font(typography.display(size: 15, fallback: .headline))
                    AccountList(accounts: accounts, selected: nil, mainKey: nil) { tray.setMainAccount($0) }
                    Text("It stays until you change it here. Any draft can still go out from another one.")
                        .font(caption).foregroundColor(.secondary)
                }
                .modifier(ReplyCardFrame())
            }
            HStack(alignment: .center, spacing: 12) {
                Text(connectedAs == nil
                    ? "Nothing goes out on its own. Continue shows 𝕏’s own page here, and you press Post or Reply."
                    : "Continue shows 𝕏’s own page here, and you press Post or Reply. Publish sends a post by the API.")
                    .foregroundColor(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                if !isAddOpen {
                    Button {
                        isAddOpen = true
                    } label: {
                        Label("New Draft", systemImage: "plus")
                    }
                    .disabled(tray.isBroken)
                    .skinButton(.secondary)
                }
            }
        }
    }

    private var addForm: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Link to the post you’re answering. Leave it empty for a new post.")
            TextField("", text: $newURL, prompt: Text("https://x.com/name/status/123…"))
                .textFieldStyle(.roundedBorder)
            Text("Your reply or post")
            TextEditor(text: $newText).frame(height: 64).modifier(ReplyFieldFrame())
            if let addError {
                Text(addError).font(caption).foregroundColor(.red)
            }
            HStack {
                Spacer()
                Button("Cancel") {
                    addError = nil
                    isAddOpen = false
                }
                .skinButton(.secondary)
                Button("Add to the List") {
                    addError = tray.add(url: newURL, text: newText)
                    guard addError == nil else { return }
                    newURL = ""
                    newText = ""
                    isAddOpen = false
                }
                .skinButton(.secondary)
            }
        }
    }

    // MARK: Threads

    @ViewBuilder
    private var emptyNote: some View {
        if tray.store.chosenThreads(now: Date()).isEmpty, tray.store.waitingPosts.isEmpty, !tray.isBroken {
            Text("Nothing waiting. Right-click any post in a column and choose Reply Later, or press New Draft.")
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 32)
        }
    }

    @ViewBuilder
    private var threadCards: some View {
        let threads = tray.isBroken ? [] : tray.store.chosenThreads(now: Date())
        if !threads.isEmpty {
            Text("Your Replies").font(typography.display(size: 13, fallback: .headline))
        }
        ForEach(threads) { thread in
            ReplyThreadCard(tray: tray, thread: thread, accounts: accounts, caption: caption)
        }
    }

    // MARK: Own posts

    @ViewBuilder
    private var postCards: some View {
        let posts = tray.isBroken ? [] : tray.store.waitingPosts
        if !posts.isEmpty {
            Text("Your Posts").font(typography.display(size: 13, fallback: .headline))
        }
        ForEach(posts) { post in
            let isPublishing = tray.publishingID == post.id
            let isUnknown = post.status == .unknown && !isPublishing
            let account = ReplyAccounts.account(of: post.account, main: tray.store.mainAccount, in: accounts)
            VStack(alignment: .leading, spacing: 8) {
                if !post.why.isEmpty { Text(post.why).fixedSize(horizontal: false, vertical: true) }
                if !post.parts.isEmpty { Text("Post 1 of \(post.parts.count + 1)").fontWeight(.semibold) }
                ReplyEditor(label: "Post", text: post.text) { tray.editPost(post.id, $0) }
                    .disabled(isUnknown || isPublishing)
                if isUnknown {
                    Text("It may be up already. Look at your profile, then choose Yes, I Posted It or Remove.")
                        .font(caption).foregroundColor(.red)
                } else {
                    ReplyFilesRow(
                        files: post.files ?? [], suggestion: post.clip,
                        onAdd: { tray.addFiles($0, to: post.id) },
                        onRemove: { tray.removeFile($0, from: post.id) })
                        .disabled(isPublishing)
                    ForEach(Array(post.parts.enumerated()), id: \.element.id) { index, part in
                        threadPart(part, title: "Post \(index + 2) of \(post.parts.count + 1)", postID: post.id)
                    }
                    if post.parts.count < ThreadPart.maxPerPost {
                        Button { tray.addPart(to: post.id) } label: { Label("Add Another Post", systemImage: "plus") }
                            .help("Makes it a thread. 𝕏 posts them all together.")
                            .skinButton(.secondary)
                            .disabled(isPublishing)
                    }
                }
                if !isUnknown {
                    Divider()
                    DraftAccountRow(
                        accounts: accounts, account: account, mainKey: mainAccount?.key, verb: "Posting as"
                    ) { tray.setAccount($0, of: post.id) }
                        .disabled(isPublishing)
                }
                HStack(spacing: 8) {
                    if !isUnknown, let account {
                        if let connectedAs = tray.secrets.accounts[account.key]?.handle, post.canPublish {
                            PublishButton(
                                account: connectedAs, micros: post.costMicros, isPublishing: isPublishing
                            ) {
                                tray.publishPost(post.id, accountKey: account.key, shownMicros: $0)
                            }
                            .disabled(tray.publishingID != nil)
                        }
                        ContinueButton(account: account) { tray.openPost(post.id, as: account) }
                            .help("𝕏’s own page, here, with everything in place. You press Post, for free.")
                            .disabled(isPublishing)
                    }
                    Spacer()
                    if isUnknown || tray.openedIDs.contains(post.id) {
                        Button("Yes, I Posted It") { tray.finishPost(post.id, status: .posted) }
                            .skinButton(.secondary)
                    }
                    ReplyRemoveButton { tray.finishPost(post.id, status: .skipped) }
                }
            }
            .replyFileDrop { tray.addFiles($0, to: post.id) }
            .modifier(ReplyCardFrame())
        }
    }

    /// Another post of the thread, with its own files.
    private func threadPart(_ part: ThreadPart, title: String, postID: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Divider()
            HStack {
                Text(title).fontWeight(.semibold)
                Spacer()
                Button { tray.removePart(part.id, from: postID) } label: { Image(systemName: "xmark") }
                    .help("Takes this post out of the thread")
                    .accessibilityLabel("Remove \(title)")
                    .skinButton(.secondary)
            }
            ReplyEditor(label: title, text: part.text) { tray.editPart(part.id, $0) }
            ReplyFilesRow(
                files: part.files ?? [], suggestion: "",
                onAdd: { tray.addFiles($0, to: part.id) },
                onRemove: { tray.removeFile($0, from: part.id) })
        }
        .replyFileDrop { tray.addFiles($0, to: part.id) }
    }

    // MARK: Finished

    @ViewBuilder
    private var finishedPart: some View {
        let threads = tray.isBroken ? [] : tray.store.finishedThreads
        let posts = tray.isBroken ? [] : tray.store.finishedPosts
        if !threads.isEmpty || !posts.isEmpty {
            DisclosureGroup("Finished (\(threads.count + posts.count))", isExpanded: $isFinishedOpen) {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(threads) { thread in
                        finishedRow(
                            thread.id, title: thread.handle.isEmpty ? "Reply" : "To @\(thread.handle)", text: thread.reply,
                            postedAs: thread.postedAs)
                    }
                    ForEach(posts) { finishedRow($0.id, title: $0.parts.isEmpty ? "Post" : "Thread", text: $0.text, postedAs: $0.postedAs) }
                }
                .padding(.top, 8)
            }
        }
    }

    private func finishedRow(_ id: String, title: String, text: String, postedAs: String?) -> some View {
        HStack(spacing: 8) {
            Text(title).fontWeight(.semibold)
            Text(text).foregroundColor(.secondary).lineLimit(1)
            Spacer(minLength: 8)
            if let postedAs { AccountTag(text: "Posted as \(postedAs)") }
            Button("Put Back") { tray.putBack(id) }
                .accessibilityLabel("Put back \(title)")
                .skinButton(.secondary)
        }
    }

    // MARK: Optional parts

    private func optionalLabel(_ title: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(title)
            Text("Optional").font(caption).foregroundColor(.secondary)
        }
    }

    private func note(_ text: String) -> some View {
        Text(text).font(caption).foregroundColor(.secondary).fixedSize(horizontal: false, vertical: true)
    }

    private var claudePart: some View {
        VStack(alignment: .leading, spacing: 10) {
            note("Copies the threads that still need a reply. Paste them to Claude, copy its answer and bring it back here with Paste Replies. Nothing is sent on its own.")
            HStack(spacing: 8) {
                Button("Copy for Claude") {
                    applySettings()
                    tray.copyForClaude()
                }
                .disabled(!tray.canCopy)
                .skinButton(.secondary)
                Button("Paste Replies") {
                    applySettings()
                    tray.pasteReplies()
                    loadFields()
                }
                .disabled(tray.isBroken)
                .skinButton(.secondary)
            }
            Text("What Claude should know")
            note("Which threads suit you, how you write, what to leave out…")
            TextEditor(text: $criteria).frame(height: 80).modifier(ReplyFieldFrame())
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var apiPart: some View {
        VStack(alignment: .leading, spacing: 10) {
            note("This needs a developer account of your own at console.x.com, and 𝕏 charges it for each search and each post published from here. Anything you post yourself on 𝕏’s page is free.")
            HStack(spacing: 6) {
                Text("Spend at most $")
                TextField("", text: $cap).frame(width: 64).textFieldStyle(.roundedBorder)
                    .accessibilityLabel("Spend at most, in dollars")
                Text("in any \(ReplyLimits.spendWindowDays) days")
            }
            .onChange(of: cap) { typed in
                if let dollars = Double(typed.replacingOccurrences(of: ",", with: ".")) { tray.setCap(dollars) }
            }
            spending
            Text("Find threads").font(typography.display(size: 13, fallback: .headline))
            searching
            Text("Publish your own posts").font(typography.display(size: 13, fallback: .headline))
            connection
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var spending: some View {
        let spent = tray.store.spentMicros(now: Date())
        let limit = tray.store.capMicros
        return HStack(spacing: 10) {
            ProgressView(value: limit == 0 ? 0 : min(1, Double(spent) / Double(limit)))
                .progressViewStyle(.linear)
                .frame(width: 140)
                .accessibilityHidden(true)
            Text("\(ReplyText.dollars(spent)) of \(ReplyText.dollars(limit)) spent in the last \(ReplyLimits.spendWindowDays) days")
                .font(caption).foregroundColor(.secondary)
        }
    }

    @ViewBuilder
    private var searching: some View {
        if tray.secrets.bearerToken == nil {
            HStack(spacing: 8) {
                Text("Your API key")
                SecureField("Bearer Token", text: $bearerToken).textFieldStyle(.roundedBorder)
                Button("Save Key") {
                    tray.setBearerToken(bearerToken)
                    bearerToken = ""
                }
                .disabled(bearerToken.isEmpty)
                .skinButton(.secondary)
            }
        } else {
            HStack(spacing: 8) {
                Text("Your API key is saved on this Mac.")
                Button("Remove") { tray.setBearerToken(nil) }.buttonStyle(.link)
            }
        }
        Text("Searches, one per line")
        note("For example: (\"recommend a book\" OR \"what should I read\") lang:en")
        TextEditor(text: $searches).frame(height: 64).modifier(ReplyFieldFrame())
        HStack(spacing: 6) {
            Text("Leave out threads older than")
            TextField("", text: $maxAgeHours).frame(width: 56).textFieldStyle(.roundedBorder)
                .accessibilityLabel("Oldest, in hours")
            Text("hours or with fewer than")
            TextField("", text: $minReplies).frame(width: 56).textFieldStyle(.roundedBorder)
                .accessibilityLabel("Fewest replies")
            Text("replies")
        }
        HStack(spacing: 8) {
            Button(tray.isSearching ? "Searching…" : "Find Threads") {
                applySettings()
                tray.find()
            }
            .disabled(!canFind)
            .skinButton(.secondary)
            let found = tray.store.foundThreads(now: Date()).count
            let runCost = "Up to \(ReplyText.dollars(ReplyLimits.maxRunMicros)) each time."
            Text(found == 0 ? runCost : "\(found) found, for Copy for Claude to hand over. \(runCost)")
                .font(caption).foregroundColor(.secondary)
        }
    }

    /// The searches typed here count before they're saved, which happens on the press.
    private var canFind: Bool {
        tray.canSearch && !searches.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    @ViewBuilder
    private var connection: some View {
        if let connectedAs {
            HStack(spacing: 8) {
                Text("Your own posts can go out as @\(connectedAs).")
                Button("Disconnect") { tray.disconnect(accountKey: accountKey) }.buttonStyle(.link)
            }
        } else {
            HStack(spacing: 8) {
                Text("Client ID")
                TextField("", text: $clientID).textFieldStyle(.roundedBorder)
                Button("Connect Account") { tray.connect(clientID: clientID, accountKey: accountKey) }
                    .disabled(clientID.isEmpty)
                    .skinButton(.secondary)
            }
            note("At console.x.com, set your app up as a Native App with this callback: \(XAuthorization.callbackURL)")
                .textSelection(.enabled)
        }
    }

    private func loadFields() {
        searches = tray.store.searches.joined(separator: "\n")
        maxAgeHours = String(tray.store.maxAgeHours)
        minReplies = String(tray.store.minReplies)
        let dollars = tray.store.capDollars
        cap = dollars == dollars.rounded() ? String(Int(dollars)) : String(format: "%.2f", dollars)
        criteria = tray.store.criteria
        clientID = tray.store.clientId
    }

    /// The fields are saved when a button needs them and when the sheet closes.
    private func applySettings() {
        guard !tray.isBroken else { return }
        // A number that can't be read changes nothing.
        tray.saveSettings(
            searches: searches, minReplies: Int(minReplies) ?? tray.store.minReplies,
            maxAgeHours: Int(maxAgeHours) ?? tray.store.maxAgeHours, criteria: criteria)
    }
}

/// A thread to answer: who wrote it, the reply, its files, and one thing to do next. "Did you post it?"
/// only comes up once it has been opened in 𝕏.
private struct ReplyThreadCard: View {
    @ObservedObject var tray: ReplyTray
    let thread: ReplyThread
    let accounts: [ReplyAccount]
    let caption: Font

    private var account: ReplyAccount? {
        ReplyAccounts.account(of: thread.account, main: tray.store.mainAccount, in: accounts)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            quote
            VStack(alignment: .leading, spacing: 8) {
                Text("Your reply").fontWeight(.semibold)
                ReplyEditor(label: "Your reply", text: thread.reply) { tray.editReply(thread.id, $0) }
                ReplyFilesRow(
                    files: thread.files ?? [], suggestion: thread.clip,
                    onAdd: { tray.addFiles($0, to: thread.id) },
                    onRemove: { tray.removeFile($0, from: thread.id) })
            }
            if thread.authorCheck != .checked { automatedHint }
            Divider()
            DraftAccountRow(
                accounts: accounts, account: account,
                mainKey: ReplyAccounts.main(tray.store.mainAccount, in: accounts)?.key, verb: "Replying as"
            ) { tray.setAccount($0, of: thread.id) }
            if tray.openedIDs.contains(thread.id) { postedQuestion } else { actions }
        }
        .modifier(ReplyCardFrame())
        .replyFileDrop { tray.addFiles($0, to: thread.id) }
    }

    private var quote: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(thread.name.isEmpty ? (thread.handle.isEmpty ? "Thread" : "@\(thread.handle)") : thread.name)
                    .fontWeight(.semibold)
                if !thread.name.isEmpty, !thread.handle.isEmpty {
                    Text("@\(thread.handle)").font(caption).foregroundColor(.secondary)
                }
                Spacer()
                Text(thread.detail(now: Date())).font(caption).foregroundColor(.secondary)
            }
            if !thread.text.isEmpty {
                Text(thread.text)
                    .foregroundColor(.secondary)
                    .lineLimit(4)
                    .textSelection(.enabled)
                    .padding(.leading, 10)
                    .overlay(alignment: .leading) {
                        Rectangle().fill(Color.secondary.opacity(0.3)).frame(width: 3)
                    }
            }
            if !thread.why.isEmpty {
                Text("Why this one: \(thread.why)")
                    .font(caption).foregroundColor(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var automatedHint: some View {
        HStack(spacing: 8) {
            Text("Not checked for 𝕏’s “Automated” label: see the profile first.")
                .font(caption).foregroundColor(.secondary)
            Button("Hide This Account") { tray.finishThread(thread.id, status: .skipped, isAutomated: true) }
                .skinButton(.secondary)
        }
    }

    private var actions: some View {
        HStack(spacing: 8) {
            if let account {
                ContinueButton(account: account) { tray.openReply(thread.id, as: account) }
                    .help("𝕏’s own reply, here, with this text and its files. You check it and press Reply.")
                Button("See the Post") { tray.openThread(thread.id, accountKey: account.key) }
                    .skinButton(.secondary)
            }
            Spacer()
            ReplyRemoveButton { tray.finishThread(thread.id, status: .skipped) }
        }
    }

    private var postedQuestion: some View {
        HStack(spacing: 8) {
            Text("Did you post it on 𝕏?").fontWeight(.semibold)
            Button("Yes, I Posted It") { tray.finishThread(thread.id, status: .posted) }
                .help("Moves it to Finished")
                .modifier(ReplyPrimaryButton())
            if let account {
                Button("No, Open Again") { tray.openReply(thread.id, as: account) }
                    .skinButton(.secondary)
            }
            Spacer()
            ReplyRemoveButton { tray.finishThread(thread.id, status: .skipped) }
        }
    }
}

/// Opens 𝕏's page in the sheet. It says and shows who the draft goes out as.
private struct ContinueButton: View {
    let account: ReplyAccount
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                AccountPhoto(account: account, side: 20)
                Text("Continue as \(account.name)").fontWeight(.semibold)
            }
            .frame(minHeight: 26)
        }
        .modifier(ReplyPrimaryButton())
    }
}

private struct ReplyRemoveButton: View {
    let action: () -> Void

    var body: some View {
        Button(action: action) { Label("Remove", systemImage: "trash") }
            .help("Moves it to Finished. Nothing changes on 𝕏.")
            .skinButton(.secondary)
    }
}

/// The card's main button, in the accent color when no skin draws it.
private struct ReplyPrimaryButton: ViewModifier {
    @Environment(\.deckSkin) private var look

    func body(content: Content) -> some View {
        if look.isNone {
            content.buttonStyle(.borderedProminent)
        } else {
            content.skinButton(.primary)
        }
    }
}

/// Publish takes two presses: the first one shows the account and the price.
private struct PublishButton: View {
    let account: String
    let micros: Int
    let isPublishing: Bool
    /// The price the button showed.
    let onPublish: (Int) -> Void
    @State private var confirmedMicros: Int? = nil
    @State private var token = 0

    private static let confirmTime: TimeInterval = 6

    /// A link typed or taken out after the first press changes the price, so it starts over.
    private var isConfirming: Bool { confirmedMicros == micros }

    private var title: String {
        if isPublishing { return "Publishing…" }
        let price = ReplyText.price(micros)
        return isConfirming ? "Publish as @\(account) for \(price)?" : "Publish · \(price)"
    }

    var body: some View {
        Button {
            token += 1
            if isConfirming {
                confirmedMicros = nil
                onPublish(micros)
                return
            }
            confirmedMicros = micros
            let current = token
            DispatchQueue.main.asyncAfter(deadline: .now() + Self.confirmTime) {
                if token == current { confirmedMicros = nil }
            }
        } label: {
            Text(title)
        }
        .skinButton(.primary)
    }
}

/// A reply or a post being edited, with its length as 𝕏 counts it. Each change goes to the tray; a new
/// text from there (another batch) replaces what's shown.
private struct ReplyEditor: View {
    let label: String
    let text: String
    let onChange: (String) -> Void
    @State private var draft = ""

    var body: some View {
        VStack(alignment: .trailing, spacing: 2) {
            TextEditor(text: $draft)
                .frame(height: 112)
                .modifier(ReplyFieldFrame())
                .accessibilityLabel(label)
            let length = ReplyText.postLength(draft)
            Text("\(length) of \(ReplyLimits.maxPostLength)")
                .font(.caption2)
                .foregroundColor(length > ReplyLimits.maxPostLength ? .red : .secondary)
        }
        .onAppear { draft = text }
        .onChange(of: text) { newText in
            if newText != draft { draft = newText }
        }
        .onChange(of: draft) { newDraft in
            if newDraft != text { onChange(newDraft) }
        }
    }
}

/// The pictures and videos of a reply, with the button that adds them. Files dropped on the card land
/// here too (`replyFileDrop`).
private struct ReplyFilesRow: View {
    let files: [String]
    /// The file the batch asked for by name, until there is one.
    let suggestion: String
    let onAdd: ([URL]) -> Void
    let onRemove: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if files.isEmpty, !suggestion.isEmpty {
                Text("Suggested file: \(suggestion)").font(.caption).foregroundColor(.secondary)
            }
            HStack(alignment: .center, spacing: 8) {
                ForEach(files, id: \.self) { file in
                    ReplyFileThumbnail(name: file) { onRemove(file) }
                }
                if files.count < ReplyFiles.maxPerPost {
                    Button {
                        pick()
                    } label: {
                        Label(files.isEmpty ? "Add Image or Video…" : "Add…", systemImage: "photo.badge.plus")
                    }
                    .help("Or drop them on this card. Up to \(ReplyFiles.maxPerPost).")
                    .skinButton(.secondary)
                }
            }
        }
    }

    private func pick() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = true
        panel.allowedContentTypes = ReplyMedia.types
        if panel.runModal() == .OK { onAdd(panel.urls) }
    }
}

private struct ReplyFileThumbnail: View {
    let name: String
    let onRemove: () -> Void
    @Environment(\.displayScale) private var displayScale
    @State private var image: NSImage? = nil

    private static let side: CGFloat = 72

    var body: some View {
        let title = ReplyFiles.displayName(name)
        ZStack {
            Color.secondary.opacity(0.15)
            if let image {
                Image(nsImage: image).resizable().scaledToFill()
            } else {
                Image(systemName: ReplyMedia.exists(name) ? "photo" : "exclamationmark.triangle")
                    .foregroundColor(.secondary)
            }
            if ReplyFiles.isVideo(name) {
                Image(systemName: "play.circle.fill").font(.title2).foregroundColor(.white).shadow(radius: 2)
            }
        }
        .frame(width: Self.side, height: Self.side)
        .clipShape(RoundedRectangle(cornerRadius: 6))
        .accessibilityElement()
        .accessibilityLabel(title)
        .overlay(alignment: .topTrailing) {
            Button(action: onRemove) {
                Image(systemName: "xmark.circle.fill")
                    .symbolRenderingMode(.palette)
                    .foregroundStyle(.white, .black.opacity(0.7))
            }
            .buttonStyle(.plain)
            .padding(3)
            .help("Remove \(title)")
            .accessibilityLabel("Remove \(title)")
        }
        .help(title)
        .task(id: name) {
            image = await ReplyMedia.thumbnail(name, side: Self.side * 2, scale: displayScale)
        }
    }
}

private struct ReplyFileDrop: ViewModifier {
    let onDrop: ([URL]) -> Void
    @State private var isTargeted = false

    func body(content: Content) -> some View {
        content
            .contentShape(Rectangle())
            .dropDestination(for: URL.self) { urls, _ in
                let files = urls.filter(\.isFileURL)
                guard !files.isEmpty else { return false }
                onDrop(files)
                return true
            } isTargeted: { isTargeted = $0 }
            .overlay {
                if isTargeted {
                    RoundedRectangle(cornerRadius: 8).strokeBorder(Color.accentColor, lineWidth: 2)
                        .padding(-8).allowsHitTesting(false)
                }
            }
    }
}

private extension View {
    func replyFileDrop(_ onDrop: @escaping ([URL]) -> Void) -> some View { modifier(ReplyFileDrop(onDrop: onDrop)) }
}

private struct ReplyFieldFrame: ViewModifier {
    func body(content: Content) -> some View {
        content
            .font(.body)
            .padding(4)
            .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(Color.secondary.opacity(0.3)))
    }
}

private struct ReplyCardFrame: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(Color.secondary.opacity(0.25)))
    }
}
