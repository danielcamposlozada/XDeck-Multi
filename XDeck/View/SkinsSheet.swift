import SwiftUI

/// The toolbar's Skins sheet (it replaced Themes): a card per skin, the current skin's variant and
/// effects, and its customization (theme, accent, typography and post font). Everything applies
/// at once.
struct SkinsSheet: View {
    let look: DeckLook
    let custom: [String: SkinCustomization]
    /// 𝕏's mode, for the previews of the Day/Night skins.
    let isDarkMode: Bool
    let onSelectSkin: (String) -> Void
    let onSelectVariant: (String) -> Void
    let onSetExtra: (String, Bool) -> Void
    /// nil in these four: Skin Default.
    let onSelectTheme: (DeckTheme?) -> Void
    let onSelectAccent: (String?) -> Void
    let onSelectTypography: (DeckTypography?) -> Void
    let onSelectPostFont: (PostFont?) -> Void
    let onReset: () -> Void

    @Environment(\.dismiss) private var dismiss
    @Environment(\.deckTypography) private var typography
    /// Which skins' Customize sections are open this session (𝕏 Default's starts open).
    @State private var expandedSkins: Set<String> = ["none"]

    static let width: CGFloat = 560
    private static let skinColumns = Array(repeating: GridItem(.fixed(160), spacing: 12), count: 3)

    private var catalog: SkinCatalog { .shared }
    private var accentText: Color { look.hexColor("brandText") }

    var body: some View {
        VStack(spacing: 0) {
            ScrollView(.vertical) {
                VStack(alignment: .leading, spacing: 14) {
                    SkinHeading("Skins", size: 17, fallback: .title2.bold())
                    skinGrid
                    variantControl
                    effects
                    customizeSection
                }
                .padding(20)
                .frame(width: Self.width, alignment: .leading)
            }
            Divider()
            footer
        }
        .frame(width: Self.width)
        .frame(maxHeight: 640)
    }

    private var footer: some View {
        HStack {
            Spacer()
            Button("Done") { dismiss() }
                .keyboardShortcut(.defaultAction)
                .skinButton(.primary)
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 12)
    }

    // MARK: Skins

    private var skinGrid: some View {
        LazyVGrid(columns: Self.skinColumns, alignment: .leading, spacing: 12) {
            ForEach(catalog.skins) { skin in
                SkinCard(
                    skin: skin,
                    previewLook: DeckLook.resolve(skinID: skin.id, custom: custom, isDarkMode: isDarkMode),
                    isSelected: skin.id == look.skin.id, isCustomized: !(custom[skin.id]?.isEmpty ?? true),
                    ring: accentText
                ) {
                    onSelectSkin(skin.id)
                }
            }
        }
        .accessibilityRepresentation {
            Picker("Skin", selection: Binding(get: { look.skin.id }, set: { onSelectSkin($0) })) {
                ForEach(catalog.skins) { Text($0.name).tag($0.id) }
            }
            .pickerStyle(.radioGroup)
        }
    }

    @ViewBuilder
    private var variantControl: some View {
        if look.skin.variants.count > 1 {
            Picker("Variant", selection: Binding(get: { look.variant.id }, set: { onSelectVariant($0) })) {
                ForEach(look.skin.variants) { Text($0.name).tag($0.id) }
            }
            .pickerStyle(.segmented)
            .disabled(look.skin.followsAppearance && look.appearanceLockName != nil)
            .help(look.skin.followsAppearance ? "Day and Night follow Appearance" : "")
        }
    }

    @ViewBuilder
    private var effects: some View {
        if !look.extras.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                sectionTitle("Effects")
                ForEach(look.extras, id: \.id) { extra in
                    extraRow(id: extra.id, isOn: extra.isOn)
                }
            }
        }
    }

    private func extraRow(id: String, isOn: Bool) -> some View {
        let info = catalog.extras[id]
        return Toggle(isOn: Binding(get: { isOn }, set: { onSetExtra(id, $0) })) {
            VStack(alignment: .leading, spacing: 2) {
                Text(info?.name ?? id)
                    .font(typography.text(size: 13, fallback: .system(size: 13)))
                Text(info?.hint ?? "")
                    .font(typography.text(size: 11, fallback: .system(size: 11)))
                    .foregroundColor(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .toggleStyle(.switch)
    }

    // MARK: Customize

    private var isExpanded: Binding<Bool> {
        Binding(
            get: { expandedSkins.contains(look.skin.id) },
            set: { isOpen in
                if isOpen { expandedSkins.insert(look.skin.id) } else { expandedSkins.remove(look.skin.id) }
            })
    }

    private var customizeSection: some View {
        DisclosureGroup(isExpanded: isExpanded) {
            VStack(alignment: .leading, spacing: 12) {
                sectionTitle("Theme")
                themeGrid
                sectionTitle("Accent")
                accentRow
                sectionTitle("Typography")
                typographyGrid
                sectionTitle("Post Font")
                postFontList
                if !look.customization.isEmpty {
                    Button("Reset to Skin Defaults", action: onReset)
                        .skinButton(.secondary)
                        .padding(.top, 4)
                }
            }
            .padding(.top, 8)
        } label: {
            Text("Customize \(look.skin.name)")
                .font(typography.display(size: 13, fallback: .headline))
        }
    }

    private func sectionTitle(_ title: String) -> some View {
        Text(title)
            .font(typography.display(size: 12, fallback: .system(size: 12, weight: .semibold)))
    }

    /// This skin's palettes first, then 𝕏 Default and the 14 themes, then the other skins' palettes.
    private var orderedThemes: [DeckTheme] {
        let own = look.skin.variants.map(\.palette)
        let mine = own.compactMap { id in DeckTheme.all.first { $0.id == id && $0.palette != nil } }
        let others = DeckTheme.skinPalettes.filter { !own.contains($0.id) }
        return mine + DeckTheme.classic + others
    }

    private static let themeColumns = Array(repeating: GridItem(.fixed(112), spacing: 10), count: 4)

    private var themeGrid: some View {
        let selected = look.customization.theme
        let defaultTheme = DeckTheme.named(look.defaultThemeID)
        return LazyVGrid(columns: Self.themeColumns, alignment: .leading, spacing: 10) {
            ThemeCard(
                theme: DeckTheme(
                    id: "", name: "Skin Default", isDark: defaultTheme.isDark, background: defaultTheme.background,
                    foreground: defaultTheme.foreground, brand: defaultTheme.brand),
                colors: defaultTheme.previewColors(isDarkMode: isDarkMode), isSelected: selected == nil,
                accent: accentText
            ) {
                onSelectTheme(nil)
            }
            ForEach(orderedThemes) { theme in
                ThemeCard(
                    theme: theme, colors: theme.previewColors(isDarkMode: isDarkMode), isSelected: theme.id == selected,
                    accent: accentText
                ) {
                    onSelectTheme(theme)
                }
            }
        }
        .accessibilityRepresentation {
            Picker("Theme", selection: Binding(
                get: { selected ?? "" }, set: { onSelectTheme($0.isEmpty ? nil : DeckTheme.named($0)) }
            )) {
                Text("Skin Default").tag("")
                ForEach(orderedThemes) { Text($0.name).tag($0.id) }
            }
            .pickerStyle(.radioGroup)
        }
    }

    private var accentRow: some View {
        let brand = Color(hex: look.theme.brand)
        return HStack(spacing: 8) {
            ForEach(DeckAccent.all) { option in
                AccentSwatch(option: option, themeBrand: brand, isSelected: option.hex == look.accent, ring: accentText) {
                    onSelectAccent(option.hex)
                }
            }
        }
        .accessibilityRepresentation {
            Picker("Accent", selection: Binding(
                get: { look.accent ?? "" }, set: { onSelectAccent($0.isEmpty ? nil : $0) }
            )) {
                ForEach(DeckAccent.all) { Text($0.name).tag($0.id) }
            }
            .pickerStyle(.radioGroup)
        }
    }

    private static let typographyColumns = Array(repeating: GridItem(.fixed(152), spacing: 11), count: 3)

    private var typographyGrid: some View {
        let selected = look.customization.typography
        let piece = DeckTypography.named(look.defaultTypographyID)
        let defaultCard = DeckTypography(
            id: "", name: "Skin Default", listed: true, displayFace: piece.displayFace, textFace: piece.textFace,
            numericFace: piece.numericFace, controlFace: piece.controlFace, sample: piece.listed ? piece.name : "This skin's own")
        return LazyVGrid(columns: Self.typographyColumns, alignment: .leading, spacing: 10) {
            TypographyCard(typography: defaultCard, isSelected: selected == nil, accent: accentText) {
                onSelectTypography(nil)
            }
            ForEach(DeckTypography.all) { option in
                TypographyCard(typography: option, isSelected: option.id == selected, accent: accentText) {
                    onSelectTypography(option)
                }
            }
        }
        .accessibilityRepresentation {
            Picker("Typography", selection: Binding(
                get: { selected ?? "" }, set: { onSelectTypography($0.isEmpty ? nil : DeckTypography.named($0)) }
            )) {
                Text("Skin Default").tag("")
                ForEach(DeckTypography.all) { Text($0.name).tag($0.id) }
            }
            .pickerStyle(.radioGroup)
        }
    }

    private static let postFontColumns = Array(repeating: GridItem(.fixed(234), spacing: 10), count: 2)

    private var postFontList: some View {
        let selected = look.customization.postFont
        let accent = look.hexColor("brand")
        let defaultFont = PostFont.named(look.defaultPostFontID)
        return LazyVGrid(columns: Self.postFontColumns, alignment: .leading, spacing: 6) {
            PostFontRow(
                font: PostFont(id: "", name: "Skin Default (\(defaultFont.name))", stack: nil, file: defaultFont.file),
                isSelected: selected == nil, accent: accent, accentText: accentText
            ) {
                onSelectPostFont(nil)
            }
            ForEach(PostFont.all) { font in
                PostFontRow(font: font, isSelected: font.id == selected, accent: accent, accentText: accentText) {
                    onSelectPostFont(font)
                }
            }
        }
        .accessibilityRepresentation {
            Picker("Post Font", selection: Binding(
                get: { selected ?? "" }, set: { onSelectPostFont($0.isEmpty ? nil : PostFont.named($0)) }
            )) {
                Text("Skin Default").tag("")
                ForEach(PostFont.all) { Text($0.name).tag($0.id) }
            }
            .pickerStyle(.radioGroup)
        }
    }
}

/// A skin's card: a miniature of the deck drawn with the skin's own look (title bar with its
/// active marker, an unread pill, two lines in its post font and a primary button), and its name.
private struct SkinCard: View {
    let skin: Skin
    let previewLook: DeckLook
    let isSelected: Bool
    let isCustomized: Bool
    let ring: Color
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 6) {
                SkinPreview()
                    .environment(\.deckSkin, previewLook)
                    .environment(\.deckTypography, previewLook.typography)
                    .frame(width: 152, height: 86)
                    .clipShape(RoundedRectangle(cornerRadius: 6))
                    .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(Color.primary.opacity(0.15), lineWidth: 1))
                HStack(spacing: 4) {
                    Text(skin.name)
                        .font(.system(size: 12))
                        .lineLimit(1)
                    if isCustomized {
                        Circle().fill(ring).frame(width: 5, height: 5).accessibilityHidden(true)
                    }
                }
            }
            .padding(4)
            .overlay(
                RoundedRectangle(cornerRadius: 9)
                    .strokeBorder(ring, lineWidth: 2)
                    .opacity(isSelected ? 1 : 0))
            .overlay(alignment: .topTrailing) { SelectionBadge(color: ring, isSelected: isSelected) }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .help(skin.description)
        .accessibilityLabel(skin.name)
        .accessibilityValue(isCustomized ? "customized" : "")
    }
}

/// The miniature inside a skin's card.
private struct SkinPreview: View {
    @Environment(\.deckSkin) private var look
    @Environment(\.deckTypography) private var typography

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            titleBar
            VStack(alignment: .leading, spacing: 4) {
                Text("Morning edition")
                    .font(look.postFont.previewFont(size: 10).weight(.semibold))
                    .foregroundColor(look.fg)
                Text("Two lines of a post")
                    .font(look.postFont.previewFont(size: 10))
                    .foregroundColor(look.hexColor("fg2"))
                button
            }
            .lineLimit(1)
            .padding(8)
            Spacer(minLength: 0)
        }
        .background(look.bg)
        .accessibilityHidden(true)
    }

    private var markerType: String { look.string("marker.type") ?? "line" }

    private var barPaint: SkinPaint? {
        if markerType == "invert" { return look.paint("marker.barFill") }
        if markerType == "gel" { return .recipe("gel") }
        if look.isNone { return .color(look.bg) }
        return look.paint("titleBar.fill")?.forPosition(0)
    }

    private var titleColor: Color {
        if markerType == "invert" || markerType == "gel" { return look.color("marker.barFg") ?? look.bg }
        return look.color("marker.titleColor") ?? look.color("title.color") ?? look.fg
    }

    private var titleBar: some View {
        HStack(spacing: 5) {
            title
            Text("3")
                .font(typography.numeric(size: 8, weight: .semibold))
                .foregroundColor(look.color("pill.fg") ?? look.hexColor("onBrand"))
                .padding(.horizontal, 4)
                .frame(height: 11)
                .background(SkinFill(paint: look.paint("pill.fill"), radius: look.pillRadius))
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 8)
        .frame(height: 22)
        .background(SkinFill(paint: barPaint))
        .overlay(alignment: .top) { markerLine }
        .overlay(alignment: .bottom) {
            Rectangle().fill(look.color("titleBar.ruleColor") ?? look.hexColor("border"))
                .frame(height: min(look.number("titleBar.ruleWidth", 1), 3))
        }
    }

    @ViewBuilder
    private var title: some View {
        let text = Text(look.string("title.case") == "uppercase" ? "HOME" : "Home")
            .font(typography.display(size: 10, fallback: .system(size: 10, weight: .semibold)))
            .italic(look.token("marker.titleItalic").bool == true)
        switch markerType {
        case "titleBlock":
            text.foregroundColor(look.color("marker.titleBlock.fg") ?? look.bg)
                .padding(.horizontal, 4)
                .background(SkinFill(
                    paint: look.paint("marker.titleBlock.fill"), radius: look.number("marker.titleBlock.radius", 0)))
        case "prompt":
            HStack(spacing: 0) {
                Text("> ").foregroundColor(look.hexColor("brand"))
                text.foregroundColor(titleColor)
            }
            .font(typography.display(size: 10, fallback: .system(size: 10, weight: .semibold)))
        default:
            text.foregroundColor(titleColor)
        }
    }

    @ViewBuilder
    private var markerLine: some View {
        if markerType == "doubleRule" {
            VStack(spacing: 2) {
                Rectangle().fill(look.fg).frame(height: 1)
                Rectangle().fill(look.fg).frame(height: 1)
            }
        } else if !look.token("marker.line").isNull {
            SkinFill(paint: look.isNone ? .color(look.hexColor("brandText")) : look.paint("marker.line.color"))
                .frame(height: look.number("marker.line.height", 2))
        }
    }

    private var button: some View {
        let style = look.string("button.style")
        return Text("Post")
            .font(typography.control(size: 9, weight: .semibold, fallback: .system(size: 9, weight: .semibold)))
            .foregroundColor(look.color("button.primary.fg") ?? look.hexColor("onBrand"))
            .padding(.horizontal, 8)
            .frame(height: 15)
            .background(SkinFill(paint: look.paint("button.primary.fill"), radius: look.isNone ? 999 : look.controlRadius))
            .overlay(
                RoundedRectangle(cornerRadius: look.controlRadius).strokeBorder(
                    look.color("button.primary.borderColor") ?? .clear,
                    lineWidth: min(look.number("button.primary.borderWidth", 0), 2)))
            .background(
                RoundedRectangle(cornerRadius: look.controlRadius)
                    .fill(style == "block" ? (look.shadows("button.primary.shadow").first?.color ?? .clear) : .clear)
                    .offset(x: 2, y: 2))
            .padding(.top, 2)
    }
}
