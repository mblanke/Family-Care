import XCTest
@testable import FamilyHub

final class ScaleTests: XCTestCase {
    func testSizesPerScale() {
        XCTAssertEqual(FHScale.compact.fontFactor * FH.baseSize, 17.16, accuracy: 0.01)
        XCTAssertEqual(FHScale.compact.touch, 48)
        XCTAssertEqual(FHScale.normal.touch, 64)
        XCTAssertEqual(FHScale.large.touch, 64)
        XCTAssertEqual(FHScale.large.fontFactor, 1.4)
    }

    func testStoredSettingWinsAtDefaultSystemSize() {
        XCTAssertEqual(FHScale.effective(stored: "compact", role: .admin, dynamicType: .large), .compact)
        XCTAssertEqual(FHScale.effective(stored: "large", role: .admin, dynamicType: .large), .large)
    }

    func testMissingOrUnknownSettingFallsBackToRoleDefault() {
        XCTAssertEqual(FHScale.effective(stored: nil, role: .parent, dynamicType: .large), .normal)
        XCTAssertEqual(FHScale.effective(stored: "bogus", role: .family, dynamicType: .large), .compact)
        XCTAssertEqual(FHScale.effective(stored: nil, role: nil, dynamicType: .large), .compact)
    }

    func testSystemAccessibilityRaisesButNeverLowers() {
        XCTAssertEqual(FHScale.effective(stored: "compact", role: .admin, dynamicType: .xxLarge), .normal)
        XCTAssertEqual(FHScale.effective(stored: "compact", role: .admin, dynamicType: .accessibility1), .large)
        XCTAssertEqual(FHScale.effective(stored: "normal", role: .parent, dynamicType: .accessibility3), .large)
        XCTAssertEqual(FHScale.effective(stored: "large", role: .admin, dynamicType: .xSmall), .large)
    }
}

final class WoundFormatTests: XCTestCase {
    private var decoder: JSONDecoder {
        let d = JSONDecoder(); d.keyDecodingStrategy = .convertFromSnakeCase; return d
    }

    private func entry(_ at: String, area: Double? = nil, closeup: Int? = nil) -> WoundEntry {
        WoundEntry(id: at.hashValue, recordedAt: at, source: "caregiver", areaCm2: area, signs: [],
                   flags: WoundFlags(level: "none", message: nil, reasons: []),
                   photos: closeup.map { [WoundPhotoRef(id: $0, kind: "closeup")] } ?? [])
    }

    func testDecodesWoundDetailFromServerShape() throws {
        let json = """
        {"wound":{"id":7,"person_id":1,"site":"sole, under big toe","laterality":"right","first_noticed":"2026-10-28",
          "cause":null,"care_plan":"Foam dressing","status":"open","healed_at":null,"created_at":"2026-11-01T09:00:00"},
         "entries":[{"id":3,"wound_id":7,"recorded_at":"2026-11-10T09:00:00","source":"clinic","length_cm":2.4,
          "width_cm":1.8,"depth_cm":0.3,"area_cm2":4.32,"tissue":"slough","drainage_amount":"moderate",
          "drainage_colour":"yellow_green","odour":true,"redness":true,"redness_cm":2.5,"warmth":null,
          "swelling":false,"maceration":null,"pain":3,"temp_c":36.9,"glucose_mmol":9.1,"dressing":"foam",
          "offloading_worn":true,"signs":["redness_over_2cm"],"clinician_note":null,"note":null,
          "flags":{"level":"same_day","message":"Call today for:","reasons":["Redness more than 2 cm from the wound edge"]},
          "photos":[{"id":11,"kind":"closeup"}]}]}
        """
        let detail = try decoder.decode(WoundDetail.self, from: Data(json.utf8))
        XCTAssertEqual(WoundFormat.title(detail.wound), "Right sole, under big toe")
        let e = detail.entries[0]
        XCTAssertEqual(e.areaCm2, 4.32)
        XCTAssertEqual(e.flags.level, "same_day")
        XCTAssertEqual(WoundFormat.summary(e),
            "2.4 × 1.8 cm (4.32 cm²) · depth 0.3 cm · bed: slough · drainage: moderate, yellow-green, odour · skin: redness 2.5 cm · pain 3/10 · 36.9 °C · glucose 9.1 mmol/L · offloading worn: yes · dressing: foam")
    }

    func testEntryBodyEncodesSnakeCaseAndOmitsBlanks() throws {
        let encoder = JSONEncoder(); encoder.keyEncodingStrategy = .convertToSnakeCase
        let body = WoundEntryIn(lengthCm: 2, widthCm: 1.5, tempC: 36.8, signs: ["wound_larger"])
        let object = try JSONSerialization.jsonObject(with: encoder.encode(body)) as! [String: Any]
        XCTAssertEqual(object["length_cm"] as? Double, 2)
        XCTAssertEqual(object["temp_c"] as? Double, 36.8)
        XCTAssertEqual(object["signs"] as? [String], ["wound_larger"])
        XCTAssertNil(object["depth_cm"])
        XCTAssertEqual(object["source"] as? String, "caregiver")
    }

    func testNumberParsing() {
        XCTAssertNil(WoundFormat.number("  "))
        XCTAssertEqual(WoundFormat.number(" 2,5 "), 2.5)
        XCTAssertNil(WoundFormat.number("two"))
        XCTAssertTrue(WoundFormat.isBlankOrNumber(""))
        XCTAssertFalse(WoundFormat.isBlankOrNumber("two"))
        XCTAssertEqual(WoundFormat.trim(2.0), "2")
        XCTAssertEqual(WoundFormat.trim(4.32), "4.32")
        XCTAssertEqual(WoundFormat.trim(1.5), "1.5")
    }

    func testYesNoKeepsUnansweredAsNil() {
        XCTAssertEqual(WoundFormat.yesNo("yes"), true)
        XCTAssertEqual(WoundFormat.yesNo("no"), false)
        XCTAssertNil(WoundFormat.yesNo(""))
    }

    func testUploadSizeCapsLongestEdgeAndNeverUpscales() {
        XCTAssertEqual(WoundFormat.uploadSize(for: CGSize(width: 4032, height: 3024)), CGSize(width: 2048, height: 1536))
        XCTAssertEqual(WoundFormat.uploadSize(for: CGSize(width: 3024, height: 4032)), CGSize(width: 1536, height: 2048))
        XCTAssertEqual(WoundFormat.uploadSize(for: CGSize(width: 320, height: 240)), CGSize(width: 320, height: 240))
    }

    func testUploadDataIsADownscaledJPEG() throws {
        let big = UIGraphicsImageRenderer(size: CGSize(width: 3000, height: 1000)).image { ctx in
            UIColor.red.setFill(); ctx.fill(CGRect(x: 0, y: 0, width: 3000, height: 1000))
        }
        let data = try XCTUnwrap(WoundFormat.uploadData(big))
        XCTAssertEqual(Array(data.prefix(3)), [0xFF, 0xD8, 0xFF])
        let decoded = try XCTUnwrap(UIImage(data: data))
        XCTAssertEqual(max(decoded.size.width, decoded.size.height) * decoded.scale, 2048, accuracy: 1)
    }

    func testSummaryOfEmptyEntry() {
        XCTAssertEqual(WoundFormat.summary(entry("2026-11-01T09:00:00")), "No measurements recorded.")
    }

    func testAreaSeriesIsOldestFirstAndSkipsUnmeasured() {
        let series = WoundFormat.areaSeries([entry("2026-11-08T09:00:00", area: 1.5),
                                             entry("2026-11-05T09:00:00"),
                                             entry("2026-11-01T09:00:00", area: 3)])
        XCTAssertEqual(series.map(\.area), [3, 1.5])
    }

    func testComparePairNeedsTwoCloseups() {
        XCTAssertNil(WoundFormat.comparePair([entry("2026-11-08T09:00:00", closeup: 2)]))
        let pair = WoundFormat.comparePair([entry("2026-11-01T09:00:00", closeup: 1),
                                            entry("2026-11-08T09:00:00", closeup: 2),
                                            entry("2026-11-09T09:00:00")])
        XCTAssertEqual(pair?.previous.id, 1)
        XCTAssertEqual(pair?.latest.id, 2)
        XCTAssertEqual(pair?.latest.date, "2026-11-08")
    }
}
