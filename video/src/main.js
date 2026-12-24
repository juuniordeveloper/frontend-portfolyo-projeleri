import "./stage.css";
import formul from "./formul.js";
import kareler from "./kareler.js";
import toplanti from "./toplanti.js";

const films = { formul, kareler, toplanti };
const id = new URL(location.href).searchParams.get("film");

// Text is measured while a film is being set up, so every width and weight has to be there first.
const samples = ["900 20px 'Doto Variable'", "600 20px 'Mona Sans Variable'", "400 20px 'Mona Sans Variable'", "800 20px 'Mona Sans Variable'", "800 20px 'Doto Variable'"];
await Promise.all(samples.map((font) => document.fonts.load(font, "Döküm İşğı ₺ 0123")));
await document.fonts.ready;
const film = films[id](document.getElementById("stage"));
film.seek(0);
window.film = film;
