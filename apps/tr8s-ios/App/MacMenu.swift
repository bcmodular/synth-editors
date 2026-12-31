import KitCore
import SwiftUI

/// Connecting to the TR-8S Kit Loader on the Mac, and how the sync stands.
struct MacMenu: View {
    @Environment(Library.self) private var library
    @State private var asks = false
    @State private var pairs = false

    var body: some View {
        Menu {
            if library.isConnected { connected } else {
                Section("These are made-up kits") {
                    Button("Connect to the Mac…", systemImage: "link") { pairs = true }
                }
            }
        } label: {
            Label("Mac", systemImage: symbol)
        }
        .sheet(isPresented: $pairs) { Pairing() }
        .confirmationDialog("Disconnect from the Mac?", isPresented: $asks, titleVisibility: .visible) {
            Button("Disconnect", role: .destructive) { Task { await library.disconnect() } }
        } message: {
            Text(library.waiting > 0 ? "Marks of \(library.waiting) kits are not on the Mac yet and will be lost."
                : "The kits are removed from this iPhone. On the Mac nothing changes.")
        }
    }

    private var symbol: String {
        if !library.isConnected { return "laptopcomputer.slash" }
        return library.trouble == nil ? "laptopcomputer" : "laptopcomputer.trianglebadge.exclamationmark"
    }

    @ViewBuilder private var connected: some View {
        Section(status) {
            Button("Sync now", systemImage: "arrow.clockwise") { Task { await library.sync() } }.disabled(library.isSyncing)
        }
        if library.trouble != nil { Button("Pair again…", systemImage: "link") { pairs = true } }
        Button("Disconnect…", systemImage: "xmark.circle", role: .destructive) { asks = true }
    }

    private var status: String {
        var lines: [String] = []
        if library.isSyncing {
            lines.append("Syncing…")
        } else if let trouble = library.trouble {
            lines.append(trouble)
        } else if let synced = library.synced {
            lines.append("Synced \(synced.formatted(date: .omitted, time: .shortened)).")
        }
        if library.waiting > 0 { lines.append("Marks of \(library.waiting) kits wait for the Mac.") }
        if !library.missing.isEmpty { lines.append("Not on the Mac under these names, so their marks stay here: \(library.missing.joined(separator: ", ")).") }
        return lines.joined(separator: " ")
    }
}

/// Typing the code that the Mac shows.
private struct Pairing: View {
    @Environment(Library.self) private var library
    @Environment(\.dismiss) private var dismiss
    @FocusState private var isTyping: Bool
    @State private var code = ""
    @State private var isBusy = false
    @State private var trouble: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Code", text: $code)
                        .font(.title2.monospaced())
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .focused($isTyping)
                        .onSubmit(connect)
                } header: {
                    Text("In the TR-8S Kit Loader on the Mac, click iPhone… and type the code it shows. Both need to be on the same Wi-Fi.")
                        .textCase(nil)
                } footer: {
                    if let trouble { Text(trouble).foregroundStyle(.red) }
                }
            }
            .navigationTitle("Connect to the Mac")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if isBusy { ProgressView() } else { Button("Connect", action: connect).disabled(PairingKey.length(of: code) != PairingKey.length) }
                }
            }
        }
        .onAppear { isTyping = true }
    }

    private func connect() {
        guard !isBusy else { return }
        (isBusy, trouble) = (true, nil)
        Task {
            trouble = await library.pair(code)
            isBusy = false
            if trouble == nil { dismiss() }
        }
    }
}
