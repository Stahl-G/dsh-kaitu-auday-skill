import XCTest
import Security
@testable import AudayLink

final class KeychainTests: XCTestCase {
    func testPairingSecretReadAndRotationInDisposableKeychain() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: root) }
        let pwd = Array(UUID().uuidString.utf8)
        var reference: SecKeychain?
        let status = pwd.withUnsafeBytes { buf in
            SecKeychainCreate(root.appendingPathComponent("synthetic.keychain-db").path, UInt32(buf.count), buf.baseAddress, false, nil, &reference)
        }
        guard status == errSecSuccess, let chain = reference else { return XCTFail("Cannot create temporary Keychain: \(status)") }
        defer { XCTAssertEqual(SecKeychainDelete(chain), errSecSuccess) }
        let secrets = PairingSecrets(testKeychain: chain)
        let profile = "synthetic-" + UUID().uuidString
        XCTAssertThrowsError(try secrets.read(profile: profile))
        let first = try CommunicationPassword.generate(), second = try CommunicationPassword.generate()
        try secrets.save(first, profile: profile)
        XCTAssertTrue(try secrets.read(profile: profile) == first)
        try secrets.save(second, profile: profile)
        XCTAssertTrue(try secrets.read(profile: profile) == second)
        XCTAssertThrowsError(try secrets.read(profile: profile + "-other"))
    }
}
