/** Cinematic photographic camera rig with independent desktop/mobile framing (SPA-003). */
import * as THREE from '../../vendor/three/three.module.js';
import { CAMERA, CAMERA_MODES, isCameraMode } from '../config.js';
import { candlePosition } from './candle.js';

const DEFAULT_FRAME = Object.freeze({
  center: new THREE.Vector3(0, 0.55, 0),
  radius: 2.2,
  detailPoint: new THREE.Vector3(0.15, 0.85, 0.1),
});

const MODE_FOV = Object.freeze({
  CINEMATIC: 33,
  MOBILE: 38,
  DETAIL: 32, CANDLE: 30, WATER: 37, STEAM: 36,
  TOP: 34,
  SIDE: 34,
  ORBIT: 33,
});

function directionFromOffset(offset) {
  return new THREE.Vector3(offset[0], offset[1], offset[2]).normalize();
}

function fitDistance(radius, fovDeg, aspect) {
  const vFov = THREE.MathUtils.degToRad(fovDeg);
  const safeAspect = Math.max(0.2, aspect);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * safeAspect);
  return Math.max(radius / Math.sin(vFov / 2), radius / Math.sin(hFov / 2));
}

function smoothstep(t) {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

export function createCameraRig({ camera, composition = 'zen-stack', mode = 'CINEMATIC' }) {
  let disposed = false;
  let aspect = 1;
  let currentComposition = composition;
  let currentMode = isCameraMode(mode) ? mode : 'CINEMATIC';
  let progress = 0;
  let elapsed = 0;
  let motionEnabled = true, showCandle = false;
  let orbitActive = false;
  let websiteMode = false, portraitWebsite = false;
  const pointer = { x: 0, y: 0, toX: 0, toY: 0 };
  const orbitTarget = new THREE.Vector3(0, 0.55, 0);

  const frame = {
    center: DEFAULT_FRAME.center.clone(),
    radius: DEFAULT_FRAME.radius,
    detailPoint: DEFAULT_FRAME.detailPoint.clone(),
    targetOffset: new THREE.Vector3(),
  };

  const current = {
    position: camera.position.clone(),
    target: new THREE.Vector3(...[0, 0.55, 0]),
    fov: camera.fov,
  };
  let transition = null;
  let finalePose = null, finaleProgress = 0;

  function isMobileFraming() {
    return currentMode === 'MOBILE' || aspect < 0.8 || (websiteMode && portraitWebsite);
  }

  function computePose(modeName = currentMode, p = progress) {
    if (finalePose && websiteMode) {
      const pose = finalePose(aspect, finaleProgress);
      return {position:new THREE.Vector3(...pose.position), target:new THREE.Vector3(...pose.target), fov:pose.fov};
    }
    const fov = MODE_FOV[modeName] ?? CAMERA.fov;
    const mobile = modeName === 'MOBILE' || (modeName === 'CINEMATIC' && (aspect < 0.8 || (websiteMode && portraitWebsite)));
    const center = frame.center;
    const target = new THREE.Vector3().copy(center);
    let dir;
    let radius = frame.radius;
    // The full-bleed 16:9 art direction needs extra side margin as the
    // desktop viewport approaches 16:10 or a square tablet.
    const reframe = THREE.MathUtils.clamp((1.77 / aspect) ** 2.15, 1, 1.65);

    // Orbit starts on a centered, fully framed overview, not the tighter
    // asymmetrical cinematic pose (the controls rotate around this target).
    if (modeName === 'ORBIT') {
      dir = directionFromOffset(CAMERA.desktopOffset);
      return { position: target.clone().addScaledVector(dir, fitDistance(radius * 1.12, fov, aspect)), target, fov };
    }
    if (modeName === 'CANDLE') {
      const origin=candlePosition(currentComposition);target.set(origin[0],.93,origin[2]);dir=directionFromOffset([.72,.35,1]);
      return {position:target.clone().addScaledVector(dir,fitDistance(.49,fov,aspect)),target,fov};
    }
    if (modeName === 'WATER') {
      target.set(2.77,.25,-.11);dir=directionFromOffset([1.54,.79,1.34]);
      return {position:target.clone().addScaledVector(dir,fitDistance(1.25,fov,aspect)),target,fov};
    }
    if (modeName === 'STEAM') {
      target.copy(center); target.y += .95; target.x += .2;
      dir = directionFromOffset([-.06, .12, 1]);
      return { position:target.clone().addScaledVector(dir,fitDistance(1.48,fov,aspect)), target, fov };
    }
    if (modeName === 'DETAIL') {
      target.copy(frame.detailPoint);
      dir = directionFromOffset(CAMERA.detailOffset);
      const d = fitDistance(Math.min(radius, 0.78) * 1.06, fov, aspect);
      return { position: target.clone().addScaledVector(dir, d), target, fov };
    }
    if (modeName === 'TOP') {
      dir = directionFromOffset(CAMERA.topOffset);
      return { position: target.clone().addScaledVector(dir, fitDistance(radius * 1.02, fov, aspect)), target, fov };
    }
    if (modeName === 'SIDE') {
      dir = directionFromOffset(CAMERA.sideOffset);
      return { position: target.clone().addScaledVector(dir, fitDistance(radius * 1.04, fov, aspect)), target, fov };
    }

    if (mobile) {
      dir = directionFromOffset(CAMERA.mobileOffset);
      // Portrait screens fit by width: use less headroom and lift the group so the
      // stones sit above centre, with warm backdrop in the upper frame.
      radius *= currentComposition === 'zen-stack' ? (showCandle ? .87 : .76) : .9;
      if(showCandle && currentComposition==='zen-stack') target.x+=.34;
      target.y += currentComposition === 'zen-stack' ? 0.57 : 0.22;
    } else {
      dir = directionFromOffset(CAMERA.desktopOffset);
      if (currentComposition === 'zen-stack') {
        // Keep the ritual to the right of the page's future text column.
        target.x -= Math.min(1.19, Math.max(0.43, aspect * 0.625)) * reframe + 0.11*THREE.MathUtils.smoothstep(reframe,1.0,1.25);
        target.y += showCandle ? .145 : .21;
      } else if (currentComposition === 'editorial-hero') {
        target.x -= 0.78;
        radius += 0.78;
      }
    }
    const margin = mobile ? 1.0 : 1.06;
    let baseDistance = fitDistance(radius * margin, fov, aspect);
    if (!mobile && currentComposition === 'zen-stack') baseDistance *= (showCandle ? .673 : .643) * reframe;
    if (websiteMode) {
      // The shot is a pure function of scroll. Its three eased moves overlap;
      // neither scroll direction nor the simulation clock is a camera input.
      const lead = smoothstep(p / .26);
      const approach = smoothstep((p - .16) / .52);
      const finish = smoothstep((p - .56) / .44);
      const dolly = 1.08 - .025 * lead - (mobile ? .08 : .19) * approach - .025 * finish;
      if (mobile) {
        // Reserve the upper portrait frame for actual HTML, not 3D text.
        // Screen-relative lift keeps the subject low even on tall iPhones.
        const viewHeight = 2 * baseDistance * 1.08 * Math.tan(fov * Math.PI / 360);
        target.y += .165 * viewHeight - .22 * approach;
        target.x += .07 * approach;
      } else {
        target.x += .58 * approach + .14 * finish;
        target.y -= .09 * approach;
      }
      const position = target.clone().addScaledVector(dir, baseDistance * dolly);
      target.y -= .05;
      return { position, target, fov };
    }
    const dolly = 1 + (0.5 - THREE.MathUtils.clamp(p, 0, 1)) * 0.16;
    const position = target.clone().addScaledVector(dir, baseDistance * dolly);
    target.y += (THREE.MathUtils.clamp(p, 0, 1) - 0.5) * 0.1;
    return { position, target, fov };
  }

  function ambientOffset(time) {
    if (finalePose || !motionEnabled || currentMode !== 'CINEMATIC' || orbitActive) return null;
    const cycle = CAMERA.ambientCycleSeconds;
    const theta = (Math.PI * 2 * time) / cycle;
    return {
      x: Math.sin(theta) * 0.2,
      y: (Math.sin(theta * 2 + 0.5) - Math.sin(0.5)) * 0.045,
      z: (Math.cos(theta) - 1) * 0.13,
    };
  }

  function applyPose(position, target, fov) {
    const fovChanged = Math.abs(camera.fov - fov) > 1e-4;
    camera.position.copy(position);
    camera.fov = fov;
    camera.lookAt(target);
    camera.updateMatrixWorld();
    if (fovChanged) camera.updateProjectionMatrix();
  }

  function beginTransition(immediate = false) {
    if (currentMode === 'ORBIT') {
      transition = null;
      return;
    }
    const goal = computePose();
    if (immediate || !Number.isFinite(CAMERA.transitionSeconds)) {
      transition = null;
      current.position.copy(goal.position);
      current.target.copy(goal.target);
      current.fov = goal.fov;
      return;
    }
    transition = {
      t: 0,
      duration: CAMERA.transitionSeconds,
      fromPosition: current.position.clone(),
      fromTarget: current.target.clone(),
      fromFov: current.fov,
      goal,
    };
  }

  function setFrame({ center, radius, detailPoint, targetOffset, immediate = true } = {}) {
    if (disposed) return;
    if (center) frame.center.copy(center);
    if (Number.isFinite(radius)) frame.radius = Math.max(0.4, radius);
    if (detailPoint) frame.detailPoint.copy(detailPoint);
    if (targetOffset) frame.targetOffset.copy(targetOffset);
    if (immediate) {
      transition = null;
      const goal = computePose();
      current.position.copy(goal.position);
      current.target.copy(goal.target);
      current.fov = goal.fov;
      // Initial ORBIT deep links have no previous cinematic camera pose.
      // Apply the resolved frame before OrbitControls takes over updates.
      if (currentMode === 'ORBIT') {
        orbitTarget.copy(goal.target);
        applyPose(current.position, current.target, current.fov);
      }
      return;
    }
    if (currentMode !== 'ORBIT') beginTransition(false);
  }

  function setAspect(width, height) {
    const next = Math.max(1, width) / Math.max(1, height);
    const portrait = width <= 768 && height >= width;
    if (Math.abs(next - aspect) < 1e-6 && portrait === portraitWebsite) return false;
    portraitWebsite = portrait;
    aspect = next;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    if (currentMode !== 'ORBIT') {
      transition = null;
      const goal = computePose();
      current.position.copy(goal.position);
      current.target.copy(goal.target);
      current.fov = goal.fov;
    }
    return true;
  }

  function setComposition(name, { immediate = false } = {}) {
    if (disposed || !name) return;
    currentComposition = name;
    beginTransition(immediate);
  }

  function syncFromOrbit() {
    current.position.copy(camera.position);
    current.target.copy(orbitTarget);
    current.fov = camera.fov;
  }

  function setMode(nextMode, { immediate = false } = {}) {
    if (disposed || !isCameraMode(nextMode)) return false;
    const changed = nextMode !== currentMode;
    const leavingOrbit = currentMode === 'ORBIT' && nextMode !== 'ORBIT';
    if (leavingOrbit) syncFromOrbit();
    currentMode = nextMode;
    if (currentMode === 'ORBIT') {
      transition = null;
      orbitActive = true;
      return changed;
    }
    orbitActive = false;
    if (changed || immediate) beginTransition(immediate);
    return changed;
  }

  function setOrbitTarget(target) {
    if (!target) return;
    if (Array.isArray(target)) orbitTarget.set(target[0], target[1], target[2]);
    else orbitTarget.copy(target);
    current.target.copy(orbitTarget);
  }

  function syncFromCamera() {
    syncFromOrbit();
  }

  function setProgress(value) {
    const next = THREE.MathUtils.clamp(Number.isFinite(value) ? value : 0, 0, 1);
    if (next === progress) return progress;
    progress = next;
    if (currentMode !== 'ORBIT') {
      transition = null;
      const goal = computePose();
      current.position.copy(goal.position);
      current.target.copy(goal.target);
      current.fov = goal.fov;
    }
    return progress;
  }

  function setPointer(x = 0, y = 0) {
    pointer.toX = websiteMode && Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
    pointer.toY = websiteMode && Number.isFinite(y) ? Math.max(-1, Math.min(1, y)) : 0;
  }

  function applyPointer(dt) {
    // Smooth only the independent pointer offset, never the scroll-based pose.
    const blend = -Math.expm1(-dt * 5.2);
    pointer.x += (pointer.toX - pointer.x) * blend;
    pointer.y += (pointer.toY - pointer.y) * blend;
    if (Math.abs(pointer.x) + Math.abs(pointer.y) < .00001) return;
    const pos = current.position, aim = current.target;
    const dx = pos.x - aim.x, dy = pos.y - aim.y, dz = pos.z - aim.z;
    const planar = Math.hypot(dx, dz), distance = Math.hypot(planar, dy);
    const yaw = Math.atan2(dx, dz) + pointer.x * .042;
    const pitch = Math.atan2(dy, planar) + pointer.y * .021;
    const reach = distance * Math.cos(pitch);
    pos.set(aim.x + Math.sin(yaw) * reach, aim.y + Math.sin(pitch) * distance, aim.z + Math.cos(yaw) * reach);
  }

  function update(delta = 0) {
    if (disposed) return;
    const dt = Number.isFinite(delta) && delta > 0 ? delta : 0;
    if (currentMode !== 'ORBIT') {
      elapsed += dt;
      if (transition) {
        transition.t += dt;
        const s = smoothstep(transition.duration > 0 ? transition.t / transition.duration : 1);
        current.position.lerpVectors(transition.fromPosition, transition.goal.position, s);
        current.target.lerpVectors(transition.fromTarget, transition.goal.target, s);
        current.fov = THREE.MathUtils.lerp(transition.fromFov, transition.goal.fov, s);
        if (transition.t >= transition.duration) {
          transition = null;
        } else {
          applyPose(current.position, current.target, current.fov);
          return;
        }
      }
      const goal = computePose();
      current.position.copy(goal.position);
      current.target.copy(goal.target);
      current.fov = goal.fov;
      const offset = ambientOffset(elapsed);
      if (offset) {
        current.position.x += offset.x;
        current.position.y += offset.y;
        current.position.z += offset.z;
      }
      if (websiteMode && !finalePose) applyPointer(dt);
      applyPose(current.position, current.target, current.fov);
    } else {
      elapsed += dt;
    }
  }

  function reset({ immediate = false } = {}) {
    progress = 0;
    orbitActive = false;
    currentMode = 'CINEMATIC';
    beginTransition(immediate);
    if (immediate) update(0);
  }

  function getTarget(out = new THREE.Vector3()) {
    return out.copy(current.target);
  }

  function getState() {
    return {
      mode: currentMode,
      composition: currentComposition,
      progress,
      elapsed,
      transitioning: Boolean(transition),
      orbitActive,
      mobileFraming: isMobileFraming(),
      fov: camera.fov,
      aspect,
      position: camera.position.toArray(),
      target: current.target.toArray(),
      distance: camera.position.distanceTo(current.target),
    };
  }

  function getBasePose(p = progress, modeName = currentMode) {
    const pose = computePose(modeName, p);
    return {
      position: pose.position.toArray(),
      target: pose.target.toArray(),
      fov: pose.fov,
    };
  }

  function dispose() {
    disposed = true;
    transition = null;
  }

  camera.aspect = aspect;
  setMode(currentMode, { immediate: true });
  update(0);

  return {
    camera,
    setFrame,
    setAspect,
    setComposition,
    setMode,
    setFinalePose(pose, p = 0) {
      if (pose !== finalePose) {
        transition = null;
        pointer.x = pointer.y = pointer.toX = pointer.toY = 0;
      }
      finalePose = pose;
      finaleProgress = THREE.MathUtils.clamp(p,0,1);
    },
    setProgress,
    setPointer,
    setWebsiteMode(enabled) {
      websiteMode = Boolean(enabled);
      pointer.x = pointer.y = pointer.toX = pointer.toY = 0;
      beginTransition(true);
    },
    setRitualFraming(enabled) { showCandle=Boolean(enabled); },
    setMotionEnabled(value) {
      motionEnabled = Boolean(value);
    },
    setOrbitTarget,
    syncFromCamera,
    update,
    reset,
    getTarget,
    getState,
    getBasePose,
    get mode() {
      return currentMode;
    },
    get composition() {
      return currentComposition;
    },
    get progress() {
      return progress;
    },
    get modes() {
      return [...CAMERA_MODES];
    },
    dispose,
  };
}
