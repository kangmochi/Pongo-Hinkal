"use client";

import { useEffect, useMemo } from "react";

export function KyotoEffects() {
  // Deterministic 16px cryptographic digits matrix for Kyoto Dusk (04/20)
  const digits = useMemo(() => {
    let out = "";
    for (let i = 0; i < 5200; i++) {
      out += ((i * 13 + 7) % 10).toString();
    }
    return out;
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(pointer: fine)").matches;

    // 1. Scroll reveal via IntersectionObserver
    const reveals = Array.from(document.querySelectorAll<HTMLElement>(".reveal"));
    if (reduced || !("IntersectionObserver" in window)) {
      reveals.forEach((el) => el.classList.add("is-visible"));
    } else {
      const io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) {
              e.target.classList.add("is-visible");
              io.unobserve(e.target);
            }
          }
        },
        { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
      );
      reveals.forEach((el) => io.observe(el));
      return () => io.disconnect();
    }
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(pointer: fine)").matches;
    if (reduced || !fine) return;

    // 2. Pointer spotlight (--mx / --my) on .glass + subtle 3D tilt on .tilt-card
    let raf = 0;
    let lastX = 0;
    let lastY = 0;

    const update = () => {
      raf = 0;
      document.querySelectorAll<HTMLElement>(".glass").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.bottom < -120 || r.top > window.innerHeight + 120) return;
        const x = ((lastX - r.left) / r.width) * 100;
        const y = ((lastY - r.top) / r.height) * 100;
        el.style.setProperty("--mx", `${x.toFixed(1)}%`);
        el.style.setProperty("--my", `${y.toFixed(1)}%`);
      });
    };

    const onMove = (e: PointerEvent) => {
      lastX = e.clientX;
      lastY = e.clientY;
      if (!raf) raf = requestAnimationFrame(update);
    };

    const tiltHandlers: (() => void)[] = [];
    document.querySelectorAll<HTMLElement>(".tilt-card").forEach((card) => {
      const onCardMove = (e: MouseEvent) => {
        const r = card.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        card.style.transform = `perspective(1100px) rotateX(${(-py * 3.2).toFixed(2)}deg) rotateY(${(px * 3.8).toFixed(2)}deg)`;
      };
      const onCardLeave = () => {
        card.style.transform = "";
      };
      card.addEventListener("mousemove", onCardMove);
      card.addEventListener("mouseleave", onCardLeave);
      tiltHandlers.push(() => {
        card.removeEventListener("mousemove", onCardMove);
        card.removeEventListener("mouseleave", onCardLeave);
      });
    });

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
      tiltHandlers.forEach((fn) => fn());
    };
  }, []);

  return (
    <>
      <div className="lightfield" aria-hidden="true">
        <div className="blob b1" />
        <div className="blob b2" />
        <div className="blob b3" />
        <div className="blob b4" />
      </div>
      <div className="gridfield" aria-hidden="true" />
      <div className="digitsfield" aria-hidden="true">
        {digits}
      </div>
    </>
  );
}
