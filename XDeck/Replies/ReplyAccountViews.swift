import SwiftUI
import WebKit

/// An account's photo in a circle, or its initial until there's one.
struct AccountPhoto: View {
    let account: ReplyAccount
    let side: CGFloat
    @ObservedObject private var photos = AccountPhotos.shared

    var body: some View {
        ZStack {
            Color(nsColor: .systemGray).opacity(0.35)
            if let image = photos.images[(account.handle ?? "").lowercased()] {
                Image(nsImage: image).resizable().interpolation(.high).scaledToFill()
            } else {
                Text((account.handle ?? account.fallbackName).prefix(1).uppercased())
                    .font(.system(size: side * 0.45, weight: .semibold))
            }
        }
        .frame(width: side, height: side)
        .clipShape(Circle())
        .overlay(Circle().strokeBorder(Color.primary.opacity(0.15)))
        .accessibilityHidden(true)
    }
}

/// The deck's accounts, one per row with its photo.
struct AccountList: View {
    let accounts: [ReplyAccount]
    let selected: String?
    let mainKey: String?
    let onChoose: (String) -> Void

    var body: some View {
        VStack(spacing: 2) {
            ForEach(accounts) { account in
                AccountRow(account: account, isSelected: account.key == selected, isMain: account.key == mainKey) {
                    onChoose(account.key)
                }
            }
        }
    }
}

private struct AccountRow: View {
    let account: ReplyAccount
    let isSelected: Bool
    let isMain: Bool
    let onChoose: () -> Void
    @State private var isHovered = false

    var body: some View {
        Button(action: onChoose) {
            HStack(spacing: 10) {
                AccountPhoto(account: account, side: 32)
                Text(account.name).font(.system(size: 15, weight: .semibold)).lineLimit(1)
                Spacer(minLength: 12)
                if isMain { AccountTag(text: "Main") }
                Image(systemName: "checkmark").fontWeight(.semibold).opacity(isSelected ? 1 : 0)
            }
            .padding(.horizontal, 10)
            .frame(minWidth: 260, minHeight: 48)
            .contentShape(Rectangle())
            .background(RoundedRectangle(cornerRadius: 8).fill(Color.primary.opacity(isHovered ? 0.1 : 0)))
        }
        .buttonStyle(.plain)
        .onHover { isHovered = $0 }
        .accessibilityLabel(account.name + (isMain ? ", main account" : ""))
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}

struct AccountTag: View {
    let text: String

    var body: some View {
        Text(text).font(.system(size: 11, weight: .medium))
            .padding(.horizontal, 7).padding(.vertical, 2)
            .background(Capsule().fill(Color.primary.opacity(0.1)))
            .fixedSize()
    }
}

/// The top of the sheet: the account the user usually replies from.
struct MainAccountPicker: View {
    let accounts: [ReplyAccount]
    let main: ReplyAccount
    let onChoose: (String) -> Void
    @State private var isOpen = false

    var body: some View {
        HStack(spacing: 8) {
            Text("Usually post as").foregroundColor(.secondary)
            Button { isOpen.toggle() } label: {
                HStack(spacing: 8) {
                    AccountPhoto(account: main, side: 28)
                    Text(main.name).font(.system(size: 15, weight: .semibold)).lineLimit(1)
                    if accounts.count > 1 { Image(systemName: "chevron.down").font(.system(size: 11, weight: .semibold)) }
                }
                .padding(.horizontal, 10)
                .frame(height: 44)
                .contentShape(Rectangle())
                .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(Color.primary.opacity(0.25)))
            }
            .buttonStyle(.plain)
            .disabled(accounts.count < 2)
            .accessibilityLabel("Usually post as \(main.name)")
            .popover(isPresented: $isOpen, arrowEdge: .bottom) {
                AccountList(accounts: accounts, selected: main.key, mainKey: main.key) {
                    isOpen = false
                    onChoose($0)
                }
                .padding(8)
            }
        }
    }
}

/// On each draft, next to its button: who it goes out as. Change is only for that draft.
struct DraftAccountRow: View {
    let accounts: [ReplyAccount]
    let account: ReplyAccount?
    let mainKey: String?
    let verb: String
    let onChoose: (String) -> Void
    @State private var isOpen = false

    var body: some View {
        HStack(spacing: 10) {
            if let account {
                AccountPhoto(account: account, side: 32)
                VStack(alignment: .leading, spacing: 1) {
                    Text(verb).font(.system(size: 12)).foregroundColor(.secondary)
                    Text(account.name).font(.system(size: 15, weight: .semibold)).lineLimit(1)
                }
                .accessibilityElement(children: .combine)
                if let mainKey, account.key != mainKey { AccountTag(text: "Not your main account") }
            } else {
                Text("Choose the account first").fontWeight(.semibold)
            }
            Spacer(minLength: 8)
            if accounts.count > 1 {
                Button(account == nil ? "Choose…" : "Change") { isOpen.toggle() }
                    .help("Only for this one")
                    .skinButton(.secondary)
                    .popover(isPresented: $isOpen, arrowEdge: .bottom) {
                        AccountList(accounts: accounts, selected: account?.key, mainKey: mainKey) {
                            isOpen = false
                            onChoose($0)
                        }
                        .padding(8)
                    }
            }
        }
        .frame(minHeight: 48)
    }
}

/// 𝕏's page in place of the list, with the account always on top.
struct ReplyComposerPane: View {
    @ObservedObject var composer: ReplyComposer
    let onBack: () -> Void
    let onPosted: () -> Void

    private var isThread: Bool { !composer.parts.isEmpty }
    private var button: String { composer.isReply ? "Reply" : isThread ? "Post All" : "Post" }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Button(action: onBack) { Label("Back to Drafts", systemImage: "arrow.left") }
                    .skinButton(.secondary)
                Spacer()
                AccountPhoto(account: composer.account, side: 32)
                VStack(alignment: .leading, spacing: 1) {
                    Text(composer.isReply ? "Replying as" : "Posting as")
                        .font(.system(size: 12)).foregroundColor(.secondary)
                    Text(composer.account.name).font(.system(size: 15, weight: .semibold))
                }
                .accessibilityElement(children: .combine)
            }
            .padding(.horizontal, 20)
            .frame(height: 56)
            Divider()
            if let notice { notice }
            // A new page is a new view: SwiftUI would keep showing the last one.
            XPageView(webView: composer.webView).id(ObjectIdentifier(composer))
        }
    }

    private var notice: AnyView? {
        switch composer.phase {
        case .posted(let url):
            return strip("Posted as \(composer.account.name).", icon: "checkmark.circle.fill", color: .green) {
                Button("View on 𝕏") { composer.webView.load(URLRequest(url: url)) }.skinButton(.secondary)
            }
        case .unsure:
            return strip("Did it post? Check here on 𝕏 before trying again, so it doesn’t go out twice.",
                         icon: "questionmark.circle.fill", color: .orange) {
                Button("Yes, I Posted It", action: onPosted).skinButton(.secondary)
                Button("Not Yet", action: onBack).skinButton(.secondary)
            }
        case .writing:
            break
        }
        if let other = composer.otherName {
            return strip("𝕏 is signed in as \(other) here, not \(composer.account.name). Go back before you post.",
                         icon: "exclamationmark.triangle.fill", color: .red) { EmptyView() }
        }
        switch composer.filesState {
        case .adding:
            return strip(
                isThread
                    ? "Adding the \(composer.parts.count + 1) posts of your thread. Wait until they’re all here."
                    : "Adding your files. Press \(button) once you see them here.", icon: "paperclip", color: .secondary) {
                ProgressView().controlSize(.small)
            }
        case .failed:
            return strip(
                isThread
                    ? "The thread isn’t complete. Don’t post it yet: try again."
                    : "Your files weren’t added. Try again, or use 𝕏’s picture button.",
                         icon: "exclamationmark.triangle.fill", color: .red) {
                Button("Show Files") {
                    NSWorkspace.shared.activateFileViewerSelecting(
                        (composer.files + composer.parts.flatMap { $0.files ?? [] }).map(ReplyMedia.url))
                }
                .skinButton(.secondary)
                Button("Try Again") { composer.retry() }.skinButton(.secondary)
            }
        case .ready:
            return nil
        }
    }

    private func strip(
        _ text: String, icon: String, color: Color, @ViewBuilder actions: () -> some View
    ) -> AnyView {
        AnyView(VStack(spacing: 0) {
            HStack(spacing: 10) {
                Image(systemName: icon).foregroundColor(color).accessibilityHidden(true)
                Text(text).fontWeight(.medium).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                actions()
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 10)
            Divider()
        })
    }
}

private struct XPageView: NSViewRepresentable {
    let webView: WKWebView

    func makeNSView(context: Context) -> WKWebView {
        DispatchQueue.main.async { webView.window?.makeFirstResponder(webView) }
        return webView
    }

    func updateNSView(_ view: WKWebView, context: Context) {}
}
