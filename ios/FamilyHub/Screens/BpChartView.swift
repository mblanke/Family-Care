import SwiftUI
import Charts

/// Two-line trend chart mirroring BpChart.tsx: clinically neutral — series are
/// distinguished by line STYLE (systolic solid, diastolic dashed, pulse dotted),
/// one ink color, no red/green, no bands. The doctor's target shows as faint dashed
/// lines at both ends of each range, explained in words under the chart.
struct BpChartView: View {
    var readings: [Reading]   // oldest → newest
    var target: BpTarget?
    var showPulse: Bool

    private struct Point: Identifiable {
        var id: Int
        var index: Int
        var label: String
        var systolic: Int
        var diastolic: Int
        var pulse: Int?
    }

    private var points: [Point] {
        readings.enumerated().map { index, reading in
            Point(id: reading.id, index: index,
                  label: Format.shortDay(reading.takenAt),
                  systolic: reading.systolic, diastolic: reading.diastolic, pulse: reading.pulse)
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if points.count < 2 {
                Text("Not enough readings for a trend yet. Save two or more and the lines appear here.")
                    .fhFont(.base)
                    .foregroundStyle(FH.inkSoft)
            } else {
                if let latest = readings.last {
                    // Visible (and read aloud) without having to interpret the lines.
                    Text("Latest: \(latest.systolic)/\(latest.diastolic) on \(Format.dayAndTime(latest.takenAt))")
                        .fhFont(.base, weight: .bold)
                }
                chart
                legend
            }
        }
    }

    private var chart: some View {
        Chart {
            ForEach(points) { point in
                LineMark(x: .value("Reading", point.index),
                         y: .value("Systolic", point.systolic),
                         series: .value("Series", "Systolic"))
                    .foregroundStyle(FH.ink)
                    .lineStyle(StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
            }
            ForEach(points) { point in
                LineMark(x: .value("Reading", point.index),
                         y: .value("Diastolic", point.diastolic),
                         series: .value("Series", "Diastolic"))
                    .foregroundStyle(FH.ink)
                    .lineStyle(StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round, dash: [12, 9]))
            }
            if showPulse {
                ForEach(points.filter { $0.pulse != nil }) { point in
                    LineMark(x: .value("Reading", point.index),
                             y: .value("Pulse", point.pulse!),
                             series: .value("Series", "Pulse"))
                        .foregroundStyle(FH.ink.opacity(0.7))
                        .lineStyle(StrokeStyle(lineWidth: 3, lineCap: .round, dash: [1, 7]))
                }
            }
            if let target {
                // Both ends of each range, so the band the doctor gave is visible, not just its top.
                ForEach(Array(Set([target.sysLow, target.sysHigh, target.diaLow, target.diaHigh])).sorted(), id: \.self) { value in
                    RuleMark(y: .value("Target", value))
                        .foregroundStyle(FH.ink.opacity(0.35))
                        .lineStyle(StrokeStyle(lineWidth: 1.5, dash: [4, 4]))
                }
            }
        }
        .chartXAxis {
            AxisMarks(values: .automatic(desiredCount: 4)) { value in
                AxisGridLine()
                AxisValueLabel {
                    if let index = value.as(Int.self), index >= 0, index < points.count {
                        Text(points[index].label).fhFont(.small)
                    }
                }
            }
        }
        .chartLegend(.hidden)
        .frame(height: 260)
        .accessibilityLabel("Blood pressure trend chart. Systolic shown as a solid line, diastolic as a dashed line\(showPulse ? ", pulse as a dotted line" : "").")
    }

    /// Plain-language legend, matching the web: a line-style swatch beside the words.
    private var legend: some View {
        VStack(alignment: .leading, spacing: 6) {
            legendRow(dash: nil, text: "Systolic, the top number")
            legendRow(dash: [10, 7], text: "Diastolic, the bottom number")
            if showPulse {
                legendRow(dash: [1, 6], text: "Pulse")
            }
            if let target {
                Text("Thin dashed lines: \(target.doctorLabel)'s range. Top number \(target.sysLow)–\(target.sysHigh), bottom number \(target.diaLow)–\(target.diaHigh).")
                    .foregroundStyle(FH.inkSoft)
            }
        }
        .fhFont(.base)
        .foregroundStyle(FH.inkSoft)
    }

    private func legendRow(dash: [CGFloat]?, text: String) -> some View {
        HStack(spacing: 10) {
            Path { path in
                path.move(to: CGPoint(x: 0, y: 2))
                path.addLine(to: CGPoint(x: 40, y: 2))
            }
            .stroke(FH.ink, style: StrokeStyle(lineWidth: 4, lineCap: .round, dash: dash ?? []))
            .frame(width: 40, height: 4)
            .accessibilityHidden(true)
            Text(text)
        }
    }
}
