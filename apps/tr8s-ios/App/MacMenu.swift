import KitCore
import SwiftUI

/// Connects to the TR-8S Kit Loader on the Mac; once connected, disconnects and syncs.
struct MacButtons: View {
    @Environment(Library.self) private var library
    @State private var asks = false
    @State private var pairs = false

    var body: some View {
        if library.isConnected { connected } else {
            Button("Connect to the Mac", systemImage: "laptopcomputer") { pairs = true }
                .sheet(isPresented: $pairs) { Pairing() }
        }
    }

    @ViewBuilder private var connected: some View {
        Button("Disconnect from the Mac", systemImage: "laptopcomputer.slash") { asks = true }
            .confirmationDialog("Disconnect from the Mac?", isPresented: $asks, titleVisibility: .visible) {
                Button("Disconnect", role: .destructive) { Task { await library.disconnect() } }
            } message: {
                Text(library.waiting > 0 ? "Marks of \(library.waiting) kits are not on the Mac yet and will be lost."
                    : "The kits are removed from this iPhone. On the Mac nothing changes.")
            }
        if library.isSyncing { ProgressView() } else {
            Button("Sync now", systemImage: "arrow.clockwise") { Task { await library.syncNow() } }
        }
    }
}

/// What keeps the marks from syncing. Nothing while all is well.
struct MacStatus: View {
    @Environment(Library.self) private var library
    @State private var pairs = false

    var body: some View {
        if !text.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                Label(text, systemImage: "laptopcomputer.trianglebadge.exclamationmark").foregroundStyle(.secondary)
                if library.isStranger { Button("Connect again…") { pairs = true } }
            }
            .font(.footnote)
            .sheet(isPresented: $pairs) { Pairing() }
        }
    }

    private var text: String {
        var lines: [String] = []
        if library.isStranger { lines.append("The Mac doesn't know this iPhone any more.") } else if library.trouble != nil { lines.append("No sync with the Mac.") }
        if library.trouble != nil && library.waiting > 0 { lines.append("Marks of \(library.waiting) kits wait for it.") }
        if !library.missing.isEmpty { lines.append("Not on the Mac under these names, so their marks stay here: \(library.missing.joined(separator: ", ")).") }
        return lines.joined(separator: " ")
    }
}

/// Takes back the last mark or shuffle.
struct UndoButton: View {
    @Environment(Library.self) private var library
    /// Shows this kit.
    let show: (Kit.ID) -> Void

    var body: some View {
        Button("Undo", systemImage: "arrow.uturn.backward") { if let kit = library.undo() { show(kit) } }
            .disabled(!library.canUndo)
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
