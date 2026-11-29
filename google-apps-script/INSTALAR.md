# Mis Cuentas en Google Sites — instalación

Tus datos quedan guardados en una **Google Sheet en tu Drive** (hojas "Cuentas" y "Movimientos").

## 1. Crear la hoja y el script (computador, 5 minutos)
1. Entra a **sheets.new** y nombra la hoja "Mis Cuentas".
2. Menú **Extensiones → Apps Script**.
3. Borra lo que aparece en `Código.gs` y pega el contenido de **Code.gs**.
4. Toca **+ → HTML**, nómbralo exactamente `Index` y pega el contenido de **Index.html**.
5. Guarda (ícono de disquete).

## 2. Publicar como aplicación web
1. **Implementar → Nueva implementación**.
2. Tipo: **Aplicación web**.
3. Ejecutar como: **Yo**.
4. Quién tiene acceso: **Solo yo** ← importante, así nadie más ve ni cambia tus datos.
5. **Implementar** → autoriza los permisos con tu cuenta de Google.
   (Si aparece "Google no verificó esta app": *Configuración avanzada → Ir a Mis Cuentas*. Es tu propio script.)
6. Copia la **URL de la aplicación web** (termina en `/exec`).

## 3. Insertarla en Google Sites
1. Abre tu sitio en **sites.google.com**.
2. **Insertar → Incorporar → Por URL** y pega la URL `/exec`.
3. Agranda el recuadro hasta que se vea completa y **Publica**.

> La página solo te mostrará tus datos a ti, con tu cuenta de Google iniciada.
> Si alguien más visita tu sitio, no verá la app.

## Uso en el celular
Abre la URL `/exec` en Safari → Compartir → **Agregar a pantalla de inicio**.

## Si cambias el código más adelante
**Implementar → Administrar implementaciones → ✏️ → Versión: Nueva versión → Implementar.**
La URL se mantiene.
