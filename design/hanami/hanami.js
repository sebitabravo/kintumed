// Maqueta Hanami: interacción mínima de las pantallas. No consulta datos ni toca el servidor.
/* global document, window, matchMedia */
(() => {
  const CLAVE = "kintumed_sonido";
  const leerPreferencia = () => {
    try {
      return localStorage.getItem(CLAVE) === "1";
    } catch {
      return false;
    }
  };
  const guardarPreferencia = (encendido) => {
    try {
      localStorage.setItem(CLAVE, encendido ? "1" : "0");
    } catch {
      /* sin almacenamiento: la preferencia vive solo en esta página */
    }
  };
  const reducido = () =>
    matchMedia("(prefers-reduced-motion: reduce)").matches || document.body.classList.contains("forzar-reducido");

  let contexto;
  // El audio se desbloquea dentro del gesto del usuario; un documento recargado no tiene activación.
  const desbloquear = () => {
    const Constructor = window.AudioContext || window.webkitAudioContext;
    if (!Constructor) return null;
    contexto ??= new Constructor();
    if (contexto.state === "suspended") contexto.resume();
    return contexto;
  };
  const sonar = () => {
    const c = contexto;
    if (!c) return;
    const t0 = c.currentTime;
    [[783.99, 0], [1046.5, 0.13]].forEach(([frecuencia, retardo]) => {
      const oscilador = c.createOscillator();
      const ganancia = c.createGain();
      oscilador.type = "sine";
      oscilador.frequency.value = frecuencia;
      ganancia.gain.setValueAtTime(0, t0 + retardo);
      ganancia.gain.linearRampToValueAtTime(0.07, t0 + retardo + 0.02);
      ganancia.gain.exponentialRampToValueAtTime(0.0001, t0 + retardo + 0.3);
      oscilador.connect(ganancia).connect(c.destination);
      oscilador.start(t0 + retardo);
      oscilador.stop(t0 + retardo + 0.32);
    });
  };

  const botones = [...document.querySelectorAll("[data-sonido-toggle]")];
  const pintar = () => {
    const encendido = leerPreferencia();
    botones.forEach((boton) => {
      boton.setAttribute("aria-pressed", String(encendido));
    });
  };
  botones.forEach((boton) =>
    boton.addEventListener("click", () => {
      const encendido = !leerPreferencia();
      guardarPreferencia(encendido);
      if (encendido) {
        desbloquear();
        sonar();
      }
      pintar();
    }),
  );
  pintar();

  document.querySelectorAll("[data-formulario]").forEach((formulario) => {
    formulario.addEventListener("submit", (evento) => evento.preventDefault());
  });

  const disposicion = document.querySelector(".disposicion");
  const tirador = document.querySelector(".tirador");
  const barra = document.querySelector(".barra");
  if (disposicion && tirador && barra) {
    let arrastrando = false;
    tirador.addEventListener("pointerdown", (evento) => {
      arrastrando = true;
      tirador.setPointerCapture(evento.pointerId);
    });
    tirador.addEventListener("pointermove", (evento) => {
      if (!arrastrando) return;
      const ancho = Math.min(360, Math.max(76, evento.clientX));
      disposicion.style.setProperty("--sidebar-ancho", ancho + "px");
      barra.dataset.compacta = String(ancho < 156);
    });
    tirador.addEventListener("pointerup", () => {
      arrastrando = false;
    });
  }

  // Celebración (solo 20-celebracion.html): una vez, sin bucle; el sonido solo si el usuario lo activó.
  const escena = document.querySelector("[data-escena]");
  const estadoVivo = document.querySelector("[data-estado-vivo]");
  const check = document.querySelector("[data-estado-vivo] .check-sutil");
  const mensajes = {
    alta: "Solicitud registrada. Folio N.º 10031.",
    despacho: "Despacho confirmado. El móvil salió por la ruta.",
    llegada: "Entrega confirmada por el servidor. El móvil llegó al destino.",
    sincronizada: "Sincronizado: la entrega quedó registrada en el servidor.",
  };
  document.querySelectorAll("[data-celebrar]").forEach((boton) =>
    boton.addEventListener("click", () => {
      if (!escena) return;
      const hito = boton.dataset.celebrar;
      const conSonido = hito !== "sincronizada" && leerPreferencia();
      if (conSonido) {
        desbloquear();
        sonar();
      }
      const fase = hito === "sincronizada" ? "llegada" : hito;
      escena.dataset.llego = "false";
      escena.dataset.fase = "reposo";
      void escena.offsetWidth;
      escena.dataset.fase = fase;
      const duracion = reducido() ? 320 : fase === "alta" ? 1180 : 1480;
      setTimeout(() => {
        if (fase === "llegada") escena.dataset.llego = "true";
      }, duracion);
      if (estadoVivo) {
        estadoVivo.querySelector(".texto-vivo").textContent = mensajes[hito];
        check.classList.remove("activo");
        void check.getBoundingClientRect();
        check.classList.add("activo");
      }
    }),
  );
  document.querySelectorAll("[data-forzar-reducido]").forEach((interruptor) =>
    interruptor.addEventListener("click", () => {
      const activo = document.body.classList.toggle("forzar-reducido");
      interruptor.setAttribute("aria-pressed", String(activo));
    }),
  );

  // Laboratorio de movimiento
  document.querySelectorAll("[data-reproducir]").forEach((boton) =>
    boton.addEventListener("click", () => {
      const objetivo = document.querySelector(boton.dataset.reproducir);
      if (!objetivo) return;
      objetivo.classList.remove("corre");
      void objetivo.offsetWidth;
      objetivo.classList.add("corre");
    }),
  );
  const morfo = document.querySelector("[data-morfo]");
  if (morfo) {
    const ciclo = [["pendiente", "Registrada"], ["activo", "Despachada"], ["finalizado", "Entregada"], ["alerta", "Suspendida"]];
    let indice = 0;
    document.querySelector("[data-morfo-boton]")?.addEventListener("click", () => {
      indice = (indice + 1) % ciclo.length;
      const [grupo, texto] = ciclo[indice];
      morfo.classList.add("cambia");
      morfo.dataset.grupo = grupo;
      setTimeout(() => {
        morfo.querySelector(".texto").textContent = texto;
        morfo.classList.remove("cambia");
      }, 140);
    });
  }
  const lista = document.querySelector("[data-fundido]");
  document.querySelector("[data-fundido-boton]")?.addEventListener("click", () => {
    if (!lista) return;
    lista.dataset.filtrando = "true";
    setTimeout(() => {
      const items = [...lista.children];
      items.push(items.shift());
      items.forEach((item) => lista.append(item));
      lista.dataset.filtrando = "false";
    }, 280);
  });
})();
