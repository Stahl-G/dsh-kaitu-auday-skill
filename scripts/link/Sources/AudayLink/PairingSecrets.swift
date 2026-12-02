import Foundation
import Security

/// The CLI always uses the user's default Keychain. Only the in-module test
/// initializer can target a disposable Keychain; no profile or IPC field can.
public struct PairingSecrets {
    private let keychain: SecKeychain?
    public init() { keychain = nil }
    init(testKeychain: SecKeychain) { keychain = testKeychain }

    private func key(_ profile: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "ai.auday.workflow-link.experimental",
         kSecAttrAccount as String: profile]
    }

    private func query(_ profile: String) -> [String: Any] {
        var result = key(profile)
        if let keychain { result[kSecMatchSearchList as String] = [keychain] }
        return result
    }

    public func save(_ password: String, profile: String) throws {
        let data = Data(password.utf8)
        let status = SecItemUpdate(query(profile) as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        if status == errSecItemNotFound {
            var item = key(profile)
            if let keychain { item[kSecUseKeychain as String] = keychain }
            item[kSecValueData as String] = data
            item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else { throw LinkError.message("keychain_save_failed") }
        } else if status != errSecSuccess { throw LinkError.message("keychain_save_failed") }
    }

    public func read(profile: String) throws -> String {
        var q = query(profile)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &result) == errSecSuccess, let data = result as? Data,
              let value = String(data: data, encoding: .utf8) else { throw LinkError.message("pair_on_local_terminal_first") }
        return value
    }
}
