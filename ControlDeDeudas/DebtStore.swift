import Foundation

/// Tipo de movimiento sobre la deuda.
enum MovementKind: String, Codable {
    case initial   // Deuda total inicial
    case increase  // (+) Nueva deuda
    case payment   // (−) Aporte / abono
}

/// Un registro en el historial.
struct Movement: Identifiable, Codable, Equatable {
    var id = UUID()
    var kind: MovementKind
    var amount: Double
    var note: String
    var date: Date

    /// Efecto con signo sobre el total.
    var signedAmount: Double {
        kind == .payment ? -amount : amount
    }
}

/// Guarda los movimientos y calcula el total adeudado.
/// Persiste en UserDefaults como JSON.
final class DebtStore: ObservableObject {
    @Published private(set) var movements: [Movement] = [] {
        didSet { save() }
    }

    private let storageKey = "debt_movements_v1"

    init() { load() }

    // MARK: - Cálculos

    var total: Double {
        movements.reduce(0) { $0 + $1.signedAmount }
    }

    var hasInitialDebt: Bool {
        movements.contains { $0.kind == .initial }
    }

    var totalPaid: Double {
        movements.filter { $0.kind == .payment }.reduce(0) { $0 + $1.amount }
    }

    var totalBorrowed: Double {
        movements.filter { $0.kind != .payment }.reduce(0) { $0 + $1.amount }
    }

    /// Historial del más reciente al más antiguo.
    var sortedMovements: [Movement] {
        movements.sorted { $0.date > $1.date }
    }

    // MARK: - Acciones

    func add(kind: MovementKind, amount: Double, note: String, date: Date = .now) {
        guard amount > 0 else { return }
        movements.append(Movement(kind: kind, amount: amount, note: note, date: date))
    }

    func delete(_ movement: Movement) {
        movements.removeAll { $0.id == movement.id }
    }

    func resetAll() {
        movements.removeAll()
    }

    // MARK: - Persistencia

    private func save() {
        if let data = try? JSONEncoder().encode(movements) {
            UserDefaults.standard.set(data, forKey: storageKey)
        }
    }

    private func load() {
        guard let data = UserDefaults.standard.data(forKey: storageKey),
              let decoded = try? JSONDecoder().decode([Movement].self, from: data)
        else { return }
        movements = decoded
    }
}

extension Double {
    /// Formato de moneda según la configuración regional del iPhone.
    var asCurrency: String {
        let f = NumberFormatter()
        f.numberStyle = .currency
        f.locale = .current
        return f.string(from: NSNumber(value: self)) ?? String(format: "%.2f", self)
    }
}
