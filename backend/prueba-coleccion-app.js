// Prueba del código de la app para la Colección NIVAN (js/45-coleccion-nivan.js), sin navegador.
// Correr:  node prueba-coleccion-app.js
const vm = require('vm'), fs = require('fs'), path = require('path');
const elementos = {};
function el(id) { return elementos[id] || (elementos[id] = { id: id, style: {}, classList: { add() {}, remove() {}, contains: () => false }, innerHTML: '', appendChild() {} }); }
const llamadas = { mostrar: [], abrir: [], toasts: [], crear: 0 };
const ctx = {
  window: { addEventListener() {} }, console, Number, Array, Object, String,
  document: { getElementById: (id) => elementos[id] || (Object.keys(elementos).some((k) => String(elementos[k].innerHTML).includes('id="' + id + '"')) ? el(id) : null), createElement: () => { const e = el('nuevo' + Math.random()); return e; }, body: { appendChild(e) { if (e.className === 'pantallaCompleta') elementos[e.id] = e; } } },
  usuarioActual: { id: 'u1', email: 'otra@gmail.com' }, estadoCuentaNivan: null,
  usuarioTieneInsigniaNivan: (u) => !!(u && u.insignia === true),
  escaparHTMLNivan: (t) => String(t), mostrarToastNivan: (t) => llamadas.toasts.push(t), alert() {}, abrirCuenta() {},
  abrirPantallaCompleta: (id) => llamadas.abrir.push(id), cerrarPantallaCompleta() {},
  mostrarProductos: (lista, cont) => llamadas.mostrar.push({ lista: lista.map((p) => p.id), cont }),
  irAMisPublicaciones() {}, abrirProducto() {},
  abrirCrearPublicacion: () => { ctx.window.__crearEnColeccionNivan = ctx.window.__abriendoOutfitNivan === true; ctx.window.__abriendoOutfitNivan = false; llamadas.crear++; },
  productos: [
    { id: 1, nombre: 'Outfit 1', coleccionNivan: true, vendedorId: 'u1', fechaCreacion: 10 },
    { id: 2, nombre: 'Prenda común', vendedorId: 'u2', fechaCreacion: 30 },
    { id: 3, nombre: 'Outfit 3', coleccionNivan: true, vendedorId: 'u1', fechaCreacion: 20 },
    { id: 4, nombre: 'Outfit pausado', coleccionNivan: true, activo: false, vendedorId: 'u1', fechaCreacion: 40 }
  ]
};
ctx.window.window = ctx.window; ctx.window.abrirPantallaCompleta = ctx.abrirPantallaCompleta;
// En el navegador las funciones globales y window son lo mismo: acá se imita con un contexto compartido.
vm.createContext(ctx); ctx.window = ctx; ctx.addEventListener = () => {};
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', '45-coleccion-nivan.js'), 'utf8'), ctx);
let fallos = 0;
function ok(n, c, x) { console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : '  →  ' + JSON.stringify(x))); if (!c) fallos++; }

el('botonColeccionNivanVender');
ok('cuenta común: no es oficial', ctx.esCuentaOficialNivan() === false);
ctx.actualizarBotonColeccionNivan();
ok('cuenta común: el botón del panel queda oculto', elementos.botonColeccionNivanVender.style.display === 'none', elementos.botonColeccionNivanVender.style);
ctx.abrirGestionColeccionNivan();
ok('cuenta común: no abre la gestión (avisa)', !llamadas.abrir.includes('pantallaGestionColeccionNivan') && llamadas.toasts.length === 1, llamadas);
ctx.crearOutfitColeccionNivan();
ok('cuenta común: no puede crear outfits', llamadas.crear === 0 && !ctx.__crearEnColeccionNivan);

ctx.usuarioActual = { id: 'u1', email: 'x@gmail.com', insignia: true };
ok('cuenta con insignia: es oficial', ctx.esCuentaOficialNivan() === true);
ctx.usuarioActual = { id: 'u1', email: 'uy@gmail.com' }; ctx.estadoCuentaNivan = { id: 'u1', insignia: true };
ok('cuenta oficial que el servidor marca con insignia (la de Uruguay): también', ctx.esCuentaOficialNivan() === true);
ctx.actualizarBotonColeccionNivan();
ok('cuenta oficial: el botón del panel se ve', elementos.botonColeccionNivanVender.style.display === '', elementos.botonColeccionNivanVender.style);

ctx.abrirGestionColeccionNivan();
ok('cuenta oficial: abre la gestión', llamadas.abrir.includes('pantallaGestionColeccionNivan'), llamadas.abrir);
ok('la gestión lista sus 2 outfits activos', /\(2\)/.test(elementos.listaGestionColeccionNivan.innerHTML), elementos.listaGestionColeccionNivan.innerHTML);
ctx.crearOutfitColeccionNivan();
ok('crear outfit abre el formulario marcado como Colección NIVAN', llamadas.crear === 1 && ctx.__crearEnColeccionNivan === true);
ctx.abrirCrearPublicacion();
ok('la próxima publicación común ya NO queda marcada', ctx.__crearEnColeccionNivan === false);

ctx.abrirColeccionNivan();
const m = llamadas.mostrar[llamadas.mostrar.length - 1];
ok('la colección muestra solo outfits activos, el más nuevo primero (3 y 1), en su propio contenedor', m.cont === 'productosColeccionNivan' && JSON.stringify(m.lista) === '[3,1]', m);
ok('y abre la pantalla de la colección', llamadas.abrir.includes('pantallaColeccionNivan'));
ctx.productos = [];
ctx.abrirColeccionNivan();
ok('sin outfits muestra el mensaje "muy pronto"', elementos.vacioColeccionNivan.style.display === '', elementos.vacioColeccionNivan.style);
console.log(fallos ? fallos + ' fallo(s)' : 'Todo bien'); process.exit(fallos ? 1 : 0);
