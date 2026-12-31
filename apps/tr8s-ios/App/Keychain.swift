import Foundation
import Security

/// The key from pairing with the Mac, kept in this phone's keychain only: not in backups that go to another device, nor in iCloud.
enum Keychain {
    private static let item: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "TR-8S Kit Loader",
                                                kSecAttrAccount: "pairing key"]

    static var key: String? {
        get {
            var found: CFTypeRef?
            let query = item.merging([kSecReturnData: true]) { $1 }
            guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
            return String(decoding: data, as: UTF8.self)
        }
        set {
            SecItemDelete(item as CFDictionary)
            guard let newValue else { return }
            let new: [CFString: Any] = [kSecValueData: Data(newValue.utf8), kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
            SecItemAdd(item.merging(new) { $1 } as CFDictionary, nil)
        }
    }
}
