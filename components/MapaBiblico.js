"use client";
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

// Lugares com coordenadas plausíveis (região do mundo bíblico), sem os de localização incerta
export function lugaresNoMapa(lugares = []) {
  return lugares.filter((l) => l.certeza !== "incerta" && Number.isFinite(l.lat) && Number.isFinite(l.lng)
    && !(l.lat === 0 && l.lng === 0) && l.lat > 5 && l.lat < 50 && l.lng > -15 && l.lng < 70);
}

// Mapa atual (OpenStreetMap) com os lugares do trecho; o balão de cada um compara a época bíblica com hoje
export default function MapaBiblico({ lugares }) {
  const el = useRef();
  useEffect(() => {
    let mapa, vivo = true;
    const pontos = lugaresNoMapa(lugares);
    if (!pontos.length) return;
    import("leaflet").then(({ default: L }) => {
      if (!vivo || !el.current) return;
      mapa = L.map(el.current, { scrollWheelZoom: false, attributionControl: true });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 12, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(mapa);
      for (const p of pontos) {
        const balao = document.createElement("div"); // montado com textContent: sem HTML vindo da IA
        const t = document.createElement("strong"); t.textContent = p.lugar; balao.appendChild(t);
        for (const [rotulo, valor] of [["Na época", p.antigamente], ["Hoje", p.hoje]]) {
          if (!valor) continue;
          const linha = document.createElement("div");
          const b = document.createElement("b"); b.textContent = `${rotulo}: `;
          linha.appendChild(b); linha.appendChild(document.createTextNode(valor)); balao.appendChild(linha);
        }
        if (p.certeza === "provável") { const c = document.createElement("em"); c.textContent = "Localização provável"; balao.appendChild(c); }
        L.circleMarker([p.lat, p.lng], {
          radius: 7, weight: 2, color: "#7a2e3a", fillColor: p.certeza === "provável" ? "#b08d57" : "#7a2e3a", fillOpacity: 0.85,
        }).addTo(mapa)
          .bindTooltip(p.lugar, { permanent: pontos.length <= 6, direction: "top", offset: [0, -6] })
          .bindPopup(balao);
      }
      if (pontos.length === 1) mapa.setView([pontos[0].lat, pontos[0].lng], 7);
      else mapa.fitBounds(L.latLngBounds(pontos.map((p) => [p.lat, p.lng])), { padding: [40, 40], maxZoom: 8 });
    });
    return () => { vivo = false; mapa?.remove(); };
  }, [lugares]);
  return <div ref={el} className="mapa" role="img" aria-label="Mapa atual com os lugares do trecho" />;
}
