# Mis Deudas (iOS)

App sencilla en SwiftUI para saber **cuánto debo en total**.

## Funciones
- Ingresar la **deuda total** inicial.
- **+ Más deuda**: suma al total.
- **− Aporte**: resta un abono al total.
- Historial con fecha y nota; desliza para eliminar un movimiento.
- Botón para reiniciar todo.
- Se guarda automáticamente en el iPhone.

## Cómo abrirla
1. En un Mac con **Xcode 15 o superior**, abre `ControlDeDeudas.xcodeproj`.
2. En *Signing & Capabilities* elige tu equipo (Apple ID).
3. Cambia el *Bundle Identifier* si Xcode lo pide (ej. `com.tunombre.misdeudas`).
4. Conecta tu iPhone (o usa el simulador) y presiona ▶︎.

Requiere iOS 16 o superior.

## Versión web (instalable desde el iPhone)
`web/mis-deudas.html`: misma app en versión web.
Ábrela en Safari → Compartir → **Agregar a pantalla de inicio**.

## Versión Google Sites (varias cuentas, ingresos/egresos, CLP)
Carpeta `google-apps-script/`. Guarda los datos en una Google Sheet.
Instrucciones: `google-apps-script/INSTALAR.md`.
