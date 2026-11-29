import SwiftUI

struct LoginView: View {
    /// Login session to sign in to ("" is the default session).
    var accountKey: String = ""
    /// The account's name, shown in the banner above the login page; nil for the default session.
    var accountLabel: String? = nil
    /// Where this account falls among the ones to sign in to, such as "Account 2 of 3".
    var progress: String? = nil
    /// Lets the user continue without signing in to this account for now.
    var onSkip: (() -> Void)? = nil
    @State var isLoading: Bool = false
    @State var url: URL = URL(string: "https://x.com/login")!
    @State var scriptExecutionRequest: String? = nil
    @Binding var isShowingAlert: Bool
    @Binding var alertMessage: String?
    @Binding var loginViewMessage: String?
    @Environment(\.deckTypography) private var typography

    var body: some View {
        VStack {
            // Always shown, even for a single account: it says which account this is and which
            // ways of signing in work inside the app.
            HStack(spacing: 10) {
                Image(systemName: "person.crop.circle.badge.plus")
                    .font(.system(size: 22))
                    .foregroundColor(.accentColor)
                VStack(alignment: .leading, spacing: 2) {
                    Text(accountLabel.map { "Sign in to the “\($0)” account" } ?? "Sign in to 𝕏")
                        .font(typography.display(size: 13, fallback: .headline))
                    if let progress {
                        Text("\(progress) · Each account keeps its own session.")
                            .font(typography.text(size: 10, fallback: .caption))
                            .foregroundColor(.secondary)
                    }
                    Text("Use your username and password — passkeys and “Sign in with Google/Apple” don't work here.")
                        .font(typography.text(size: 10, fallback: .caption))
                        .foregroundColor(.secondary)
                }
                Spacer()
                if let onSkip {
                    Button("Skip for Now", action: onSkip)
                        .help("Its columns show 𝕏's login page until you sign in there")
                }
            }
            .padding(.bottom, 4)
            WebView(
                isLoading: $isLoading, url: $url, alertMessage: $alertMessage,
                messageFromWebView: $loginViewMessage,
                scriptExecutionRequest: scriptExecutionRequest,
                makeConfiguration: { WebViewConfigurations.makeConfiguration(
                    onLoadScripts: [.findUserName, .findThemeColor], accountKey: accountKey) })
        }
        .padding()
        .onChange(of: alertMessage) { message in
            isShowingAlert = message != nil
        }
    }
}
