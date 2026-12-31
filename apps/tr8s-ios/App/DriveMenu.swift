import AuthenticationServices
import KitCore
import SwiftUI

/// Connecting to Google Drive, and what is on the phone.
struct DriveMenu: View {
    @Environment(Library.self) private var library
    @Environment(\.webAuthenticationSession) private var browser
    @State private var asks = false

    var body: some View {
        Menu {
            if library.isConnected { connected } else { connect }
        } label: {
            Label("Google Drive", systemImage: symbol)
        }
        .confirmationDialog("Disconnect Google Drive?", isPresented: $asks, titleVisibility: .visible) {
            Button("Disconnect", role: .destructive) { Task { await library.disconnect() } }
        } message: {
            Text(library.waiting > 0 ? "The marks of \(library.waiting) kits are not in Drive yet and will be lost."
                : "The kits are removed from this iPhone. In Drive nothing changes.")
        }
    }

    private var symbol: String {
        if !library.isConnected { "icloud.slash" } else if library.trouble != nil { "exclamationmark.icloud" } else { "checkmark.icloud" }
    }

    @ViewBuilder private var connect: some View {
        if let client = Library.client {
            Section("These are made-up kits") {
                Button("Connect Google Drive", systemImage: "link") { Task { await signIn(client) } }
            }
        } else {
            Text("This build has no Google client ID: see the README")
        }
    }

    @ViewBuilder private var connected: some View {
        Section(status) {
            Button("Update now", systemImage: "arrow.clockwise") { Task { await library.sync() } }.disabled(library.isSyncing)
        }
        Section {
            if library.toDownload > 0 {
                Button("Stop downloading (\(library.toDownload) left)", systemImage: "stop.circle") { library.stopDownload() }
            } else {
                Button("Download the kits shown", systemImage: "arrow.down.circle") { library.download() }
            }
            Button("Remove downloads", systemImage: "trash") { library.removeDownloads() }
        }
        Button("Disconnect…", systemImage: "xmark.circle", role: .destructive) { asks = true }
    }

    private var status: String {
        let waiting = library.waiting > 0 ? " Marks of \(library.waiting) kits wait to be sent." : ""
        if let trouble = library.trouble { return trouble + waiting }
        guard let synced = library.synced, !library.isSyncing else { return "Looking into Drive…" }
        return "Updated \(synced.formatted(date: .omitted, time: .shortened)), \(library.size()) on this iPhone." + waiting
    }

    private func signIn(_ client: String) async {
        let sign = GoogleSignIn(client: client)
        do {
            let back = try await browser.authenticate(using: sign.page, callback: .customScheme(sign.scheme), additionalHeaderFields: [:])
            await library.finish(sign, back)
        } catch ASWebAuthenticationSessionError.canceledLogin {
        } catch {
            library.problem = error.localizedDescription
        }
    }
}
