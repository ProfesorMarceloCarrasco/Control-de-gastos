import SwiftUI

struct ContentView: View {
    @EnvironmentObject private var store: DebtStore
    @State private var sheetKind: MovementKind?
    @State private var confirmReset = false

    var body: some View {
        NavigationStack {
            List {
                Section { totalCard }
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())

                Section { actionButtons }
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())

                Section("Historial") {
                    if store.movements.isEmpty {
                        Text("Aún no hay movimientos.")
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(store.sortedMovements) { m in
                            MovementRow(movement: m)
                                .swipeActions {
                                    Button(role: .destructive) {
                                        store.delete(m)
                                    } label: {
                                        Label("Eliminar", systemImage: "trash")
                                    }
                                }
                        }
                    }
                }
            }
            .navigationTitle("Mis Deudas")
            .toolbar {
                if !store.movements.isEmpty {
                    Button(role: .destructive) {
                        confirmReset = true
                    } label: {
                        Image(systemName: "arrow.counterclockwise")
                    }
                }
            }
            .confirmationDialog("¿Borrar todo el registro?",
                                isPresented: $confirmReset,
                                titleVisibility: .visible) {
                Button("Borrar todo", role: .destructive) { store.resetAll() }
            }
            .sheet(item: $sheetKind) { kind in
                AddMovementView(kind: kind)
            }
        }
    }

    // MARK: - Tarjeta del total

    private var totalCard: some View {
        VStack(spacing: 8) {
            Text("Debo en total")
                .font(.headline)
                .foregroundStyle(.white.opacity(0.85))
            Text(store.total.asCurrency)
                .font(.system(size: 44, weight: .bold, design: .rounded))
                .foregroundStyle(.white)
                .minimumScaleFactor(0.5)
                .lineLimit(1)
            if store.hasInitialDebt {
                HStack(spacing: 24) {
                    VStack {
                        Text("Pagado").font(.caption)
                        Text(store.totalPaid.asCurrency).font(.subheadline.bold())
                    }
                    VStack {
                        Text("Deuda acumulada").font(.caption)
                        Text(store.totalBorrowed.asCurrency).font(.subheadline.bold())
                    }
                }
                .foregroundStyle(.white.opacity(0.9))
                .padding(.top, 4)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28)
        .background(
            LinearGradient(colors: store.total > 0 ? [.red, .orange] : [.green, .teal],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
        )
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
        .padding(.vertical, 8)
    }

    // MARK: - Botones + / −

    @ViewBuilder
    private var actionButtons: some View {
        if !store.hasInitialDebt {
            Button {
                sheetKind = .initial
            } label: {
                Label("Ingresar deuda total", systemImage: "square.and.pencil")
                    .frame(maxWidth: .infinity)
                    .padding()
            }
            .buttonStyle(.borderedProminent)
        } else {
            HStack(spacing: 16) {
                bigButton(symbol: "minus", title: "Aporte", color: .green) {
                    sheetKind = .payment
                }
                bigButton(symbol: "plus", title: "Más deuda", color: .red) {
                    sheetKind = .increase
                }
            }
        }
    }

    private func bigButton(symbol: String, title: String, color: Color,
                           action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 6) {
                Image(systemName: symbol)
                    .font(.system(size: 32, weight: .bold))
                Text(title).font(.headline)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 18)
            .foregroundStyle(.white)
            .background(color)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
        .buttonStyle(.plain)
    }
}

extension MovementKind: Identifiable {
    var id: String { rawValue }
}

// MARK: - Fila del historial

struct MovementRow: View {
    let movement: Movement

    private var title: String {
        switch movement.kind {
        case .initial: return "Deuda inicial"
        case .increase: return "Nueva deuda"
        case .payment: return "Aporte"
        }
    }

    private var color: Color {
        movement.kind == .payment ? .green : .red
    }

    var body: some View {
        HStack {
            Image(systemName: movement.kind == .payment ? "minus.circle.fill" : "plus.circle.fill")
                .foregroundStyle(color)
                .font(.title2)
            VStack(alignment: .leading, spacing: 2) {
                Text(movement.note.isEmpty ? title : movement.note)
                    .font(.body)
                Text(movement.date.formatted(date: .abbreviated, time: .shortened))
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            Text((movement.kind == .payment ? "−" : "+") + movement.amount.asCurrency)
                .font(.body.monospacedDigit().bold())
                .foregroundStyle(color)
        }
    }
}

#Preview {
    ContentView().environmentObject(DebtStore())
}
