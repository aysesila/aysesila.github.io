"use strict";

const cameraProject = document.querySelector("#camera");
const cameraFilm = cameraProject.querySelector("video");

cameraProject.addEventListener("toggle", () => {
  if (!cameraProject.open && !cameraFilm.paused) cameraFilm.pause();
});
