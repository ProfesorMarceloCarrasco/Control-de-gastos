import SwiftUI

/// Formulario para ingresar la deuda inicial, sumar deuda (+) o registrar un aporte (−).
struct AddMovementView: View {
    let kind: MovementKind

    @EnvironmentObject private var store: DebtStore
    @Environment(\.dismiss) private var dismiss

    @State private var amountText = ""
    @State private var note = ""
    @State private var date = Date()
    @FocusState private var amountFocused: Bool

    private var title: String {
        switch kind {
        case .initial: return "Deuda total"
        case .increase: return "Agregar deuda (+)"
        case .payment: return "Registrar aporte (−)"
        }
    }

    /// Acepta coma o punto como separador decimal.
    private var amount: Double? {
        let cleaned = amountText
            .replacingOccurrences(of: " ", with: "")
            .replacingOccurrences(of: ",", with: ".")
        return Double(cleaned)
    }

    private var isValid: Bool {
        guard let a = amount, a > 0 else { return false }
        return true
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Monto") {
                    TextField("0", text: $amountText)
                        .keyboardType(.decimalPad)
                        .font(.system(size: 34, weight: .semibold, design: .rounded))
                        .focused($amountFocused)
                }

                if kind == .payment, let a = amount, a > store.total, store.total > 0 {
                    Text("El aporte supera lo que debes (\(store.total.asCurrency)).")
                        .font(.footnote)
                        .foregroundStyle(.orange)
                }

                Section("Detalle (opcional)") {
                    TextField("Ej: Tarjeta, préstamo, cuota…", text: $note)
                    DatePicker("Fecha", selection: $date)
                }
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Guardar") {
                        if let a = amount {
                            store.add(kind: kind, amount: a,
                                      note: note.trimmingCharacters(in: .whitespaces),
                                      date: date)
                        }
                        dismiss()
                    }
                    .disabled(!isValid)
                }
            }
            .onAppear { amountFocused = true }
        }
        .presentationDetents([.medium, .large])
    }
}
