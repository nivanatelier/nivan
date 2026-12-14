// Prueba del código de la app para los envíos (js/43-envios.js), sin navegador: cálculo del envío y textos de comprador y vendedor.
// Correr:  node prueba-envios-app.js
const vm = require('vm'), fs = require('fs'), path = require('path');
const opciones = [{ value: '', textContent: 'Elegir' }, { value: 'Domicilio', textContent: 'Envío a domicilio' }, { value: 'Retiro', textContent: 'Retiro en punto' }];
const sel = { id: 'envioCompra', options: opciones, value: '', parentNode: { appendChild() {} } };
const ctx = {
  window: { addEventListener() {} }, document: { getElementById: (id) => id === 'envioCompra' ? sel : null, addEventListener() {}, hidden: false, createElement: () => ({ style: {} }) },
  setInterval() {}, setTimeout() {}, console,
  paisNivan: () => 'AR', simboloMonedaNivan: () => '$', formatearDineroNivan: (n) => Number(n).toLocaleString('es-AR'), escaparHTMLNivan: (t) => String(t),
  carrito: [], cuponAplicadoNivan: null, calcularDescuentoCuponNivan: () => 0,
  Array, Object, Number, String, Math
};
ctx.window.window = ctx.window; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', '43-envios.js'), 'utf8'), ctx);
const W = ctx.window; let fallos = 0;
function ok(n, c, x) { console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : '  →  ' + JSON.stringify(x))); if (!c) fallos++; }
// 50.000 de un vendedor
vm.runInContext("carrito = [{ id: 1, vendedorId: 'v1', precioUnitario: 50000, cantidad: 1 }]", ctx);
let r = W.calcularEnvioCompraNivan('Domicilio');
ok('50.000 a domicilio: envío 18.000, total 68.000', r.envio === 18000 && r.total === 68000, r);
r = W.calcularEnvioCompraNivan('Sucursal');
ok('50.000 a sucursal: envío 16.000', r.envio === 16000 && r.total === 66000, r);
r = W.calcularEnvioCompraNivan('Retiro');
ok('"Retiro" (viejo) cuenta como sucursal', r.tipo === 'sucursal', r);
ok('sin elegir método no calcula', W.calcularEnvioCompraNivan('') === null);
vm.runInContext("carrito = [{ id: 1, vendedorId: 'v1', precioUnitario: 45000, cantidad: 2 }]", ctx);
r = W.calcularEnvioCompraNivan('Domicilio');
ok('90.000 (el viejo mínimo): ya no es gratis', r.envio === 18000 && r.total === 108000, r);
vm.runInContext("carrito = [{ id: 1, vendedorId: 'v1', precioUnitario: 50000, cantidad: 2 }]", ctx);
r = W.calcularEnvioCompraNivan('Domicilio');
ok('100.000 justos: gratis', r.envio === 0 && r.total === 100000, r);
vm.runInContext("carrito = [{ id: 1, vendedorId: 'v1', precioUnitario: 60000, cantidad: 1 }, { id: 2, vendedorId: 'v2', precioUnitario: 100000, cantidad: 1 }]", ctx);
r = W.calcularEnvioCompraNivan('Sucursal');
ok('dos vendedores: uno gratis (100.000) y el otro paga 16.000', r.pedidos.length === 2 && r.envio === 16000 && r.total === 176000, r);
vm.runInContext("carrito = [{ id: 1, vendedorId: 'v1', precioUnitario: 100000, cantidad: 1 }]; cuponAplicadoNivan = { vendedorId: 'v1' }; calcularDescuentoCuponNivan = () => 15000", ctx);
r = W.calcularEnvioCompraNivan('Domicilio');
ok('100.000 con cupón de 15.000 → 85.000: paga envío (103.000)', r.envio === 18000 && r.total === 103000, r);
ok('texto vendedor: sucursal', W.textoEnvioNivan({ envioTipo: 'sucursal', envio: 'Sucursal' }, 'venta') === 'Envío a sucursal');
ok('texto comprador: domicilio con costo', /Envío a domicilio · \$18\.000/.test(W.textoEnvioNivan({ envioTipo: 'domicilio', envioComprador: 18000, pais: 'AR' }, 'compra')), W.textoEnvioNivan({ envioTipo: 'domicilio', envioComprador: 18000, pais: 'AR' }, 'compra'));
ok('texto comprador: gratis', /gratis/.test(W.textoEnvioNivan({ envioTipo: 'sucursal', envioComprador: 0 }, 'compra')));
ok('pedido viejo: muestra lo que tenía', W.textoEnvioNivan({ envio: 'Retiro' }, 'venta') === 'Retiro');
const b = W.bloqueEnvioVendedorNivan({ envioTipo: 'domicilio', envioCosto: 18000, envioGratis: false, estado: 'pendiente', pais: 'AR' });
ok('el vendedor ve cuánto le suma NIVAN por el envío, sin tono de reproche', !/pagalo vos/.test(b) && /NIVAN te suma/.test(b) && /\$18\.000/.test(b), b);
const g = W.bloqueEnvioVendedorNivan({ envioTipo: 'sucursal', envioCosto: 0, envioAprox: 16000, envioGratis: true, estado: 'pendiente', pais: 'AR' });
ok('envío gratis: solo dice que tiene envío gratis y corre por su cuenta', /tiene envío gratis y corre por tu cuenta/.test(g) && !/aceptaste/.test(g) && !/pagalo vos/.test(g), g);
ok('pedido cancelado: no muestra el bloque', W.bloqueEnvioVendedorNivan({ envioTipo: 'domicilio', envioCosto: 18000, estado: 'cancelado' }) === '');
ok('pedido sin envío (Uruguay/viejo): no muestra el bloque', W.bloqueEnvioVendedorNivan({ envio: 'Retiro' }) === '');
// ---- Uruguay: Correo Uruguayo, a sucursal o a domicilio ----
ctx.paisNivan = () => 'UY';
vm.runInContext("carrito = [{ id: 1, vendedorId: 'v1', precioUnitario: 1000, cantidad: 1 }]; cuponAplicadoNivan = null", ctx);
r = W.calcularEnvioCompraNivan('Domicilio');
ok('UY 1.000 a domicilio: envío 210, total 1.210', r && r.tipo === 'domicilio' && r.envio === 210 && r.total === 1210, r);
r = W.calcularEnvioCompraNivan('Sucursal');
ok('UY 1.000 a sucursal: envío 210, total 1.210', r && r.tipo === 'sucursal' && r.envio === 210 && r.total === 1210, r);
r = W.calcularEnvioCompraNivan('Retiro');
ok('UY "Retiro" (viejo) cuenta como sucursal', r && r.tipo === 'sucursal', r);
ok('UY sin elegir método no calcula', W.calcularEnvioCompraNivan('') === null);
vm.runInContext("carrito = [{ id: 1, vendedorId: 'v1', precioUnitario: 750, cantidad: 2 }]", ctx);
r = W.calcularEnvioCompraNivan('Sucursal');
ok('UY 1.500 justos: gratis', r && r.envio === 0 && r.total === 1500, r);
ok('UY texto comprador: sucursal con costo', /sucursal de Correo Uruguayo/.test(W.textoEnvioNivan({ envioTipo: 'sucursal', envioComprador: 210, pais: 'UY' }, 'compra')), W.textoEnvioNivan({ envioTipo: 'sucursal', envioComprador: 210, pais: 'UY' }, 'compra'));
ok('UY texto comprador: domicilio', /domicilio por Correo Uruguayo/.test(W.textoEnvioNivan({ envioTipo: 'domicilio', envioComprador: 0, pais: 'UY' }, 'compra')));
ok('UY pedido anterior (correo) se sigue mostrando igual', W.textoEnvioNivan({ envioTipo: 'correo', envioComprador: 210, pais: 'UY' }, 'venta') === 'Envío por Correo Uruguayo');
const bu = W.bloqueEnvioVendedorNivan({ envioTipo: 'sucursal', envioCosto: 210, envioGratis: false, estado: 'pendiente', pais: 'UY' });
ok('UY vendedor: ve que es a sucursal y que despache por Correo Uruguayo', /sucursal de Correo Uruguayo/.test(bu) && /Correo Uruguayo<\/b>/.test(bu) && /\$210/.test(bu), bu);
const bc = W.bloqueEnvioVendedorNivan({ envioTipo: 'correo', envioCosto: 210, envioGratis: false, estado: 'pendiente', pais: 'UY' });
ok('UY pedido anterior (correo): el aviso del vendedor sigue igual', /Enviá este pedido por Correo Uruguayo/.test(bc), bc);
ctx.paisNivan = () => 'AR';
console.log(fallos ? fallos + ' fallo(s)' : 'Todo bien'); process.exit(fallos ? 1 : 0);
