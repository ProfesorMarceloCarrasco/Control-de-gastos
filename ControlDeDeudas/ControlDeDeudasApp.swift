import SwiftUI

@main
struct ControlDeDeudasApp: App {
    @StateObject private var store = DebtStore()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(store)
        }
    }
}
