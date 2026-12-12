import Foundation

/// Unsaved form text kept on the device, so an interruption (a call, a nurse, the app being
/// closed) does not lose a half-written wound entry or care note. Keyed by account and record.
// shortcut: plain JSON in UserDefaults, text fields only (photos are not kept); move to a file
// store if drafts ever need photos or grow past a few KB.
enum Drafts {
    static let prefix = "fh.draft."

    static func key(_ kind: String, user: Int?, record: Int?) -> String {
        "\(prefix)\(kind).\(user ?? 0).\(record ?? 0)"
    }

    static func save<T: Encodable>(_ value: T, key: String) {
        guard let data = try? JSONEncoder().encode(value) else { return }
        UserDefaults.standard.set(data, forKey: key)
    }

    static func load<T: Decodable>(_ type: T.Type, key: String) -> T? {
        guard let data = UserDefaults.standard.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }

    static func clear(key: String) {
        UserDefaults.standard.removeObject(forKey: key)
    }

    /// On sign-out: drop every draft.
    static func clearAll() {
        for key in UserDefaults.standard.dictionaryRepresentation().keys where key.hasPrefix(prefix) {
            UserDefaults.standard.removeObject(forKey: key)
        }
    }
}
