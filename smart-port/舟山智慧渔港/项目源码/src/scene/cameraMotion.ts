import { MathUtils, Spherical, Vector3 } from 'three';
import type { OrbitControls } from 'three-stdlib';
import type { CamCommand } from '../store';
import { entityDistance, entityPos } from './entity';

export class CameraMotion {
  private command: CamCommand | null = null;
  private progress = 0;
  private from = new Spherical();
  private to = new Spherical();
  private orbit = new Spherical();
  private fromTarget = new Vector3();
  private toTarget = new Vector3();

  stop() {
    this.command = null;
  }

  resize(ratio: number, fit: number) {
    if (!this.command) return;
    this.from.radius *= ratio;
    this.to.radius = this.command.follow
      ? entityDistance(this.command.follow.kind) * Math.min(fit, 1.8)
      : this.to.radius * ratio;
  }

  start(c: OrbitControls, cmd: CamCommand, fit: number) {
    const position = c.object.position;
    this.fromTarget.copy(c.target);
    this.from.setFromVector3(position.clone().sub(c.target));
    this.toTarget.copy(c.target);
    const pendingZoom = this.command?.kind === 'zoom' ? this.to.radius : this.from.radius;
    this.to.copy(this.from);
    if (cmd.kind === 'zoom') {
      this.to.radius = pendingZoom * (cmd.dist ?? 1);
    } else if (cmd.pos && cmd.target) {
      this.toTarget.set(...cmd.target);
      this.to.setFromVector3(new Vector3(...cmd.pos).sub(this.toTarget));
      this.to.radius *= fit;
    } else {
      if (cmd.target) this.toTarget.set(...cmd.target);
      this.to.phi = Math.min(this.from.phi, Math.acos(.4));
      this.to.radius = cmd.follow ? entityDistance(cmd.follow.kind) * Math.min(fit, 1.8) : cmd.dist ?? 90;
    }
    this.to.radius = MathUtils.clamp(this.to.radius, c.minDistance, c.maxDistance);
    // 跨过 ±π 时走短弧，避免反向绕行一整圈。
    const delta = this.to.theta - this.from.theta;
    this.to.theta = this.from.theta + Math.atan2(Math.sin(delta), Math.cos(delta));

    // 清空上次拖动的惯性，并还原当前构图作为动画起点。
    const damping = c.enableDamping;
    c.enableDamping = false;
    c.update();
    c.enableDamping = damping;
    this.command = cmd;
    this.progress = 0;
    this.apply(c, 0);
  }

  step(c: OrbitControls, dt: number, reduced: boolean) {
    const cmd = this.command;
    if (!cmd) return;
    if (cmd.follow) {
      const p = entityPos(cmd.follow.kind, cmd.follow.id);
      if (!p) return this.stop();
      this.toTarget.copy(p);
    }
    const duration = cmd.kind === 'zoom' ? .22 : .85;
    this.progress = reduced ? 1 : Math.min(1, this.progress + Math.min(dt, .1) / duration);
    this.apply(c, MathUtils.smoothstep(this.progress, 0, 1));
    if (!cmd.follow && this.progress === 1) this.stop();
  }

  private apply(c: OrbitControls, k: number) {
    // 独立插值观察点、距离和角度，避免镜头横穿观察点。
    this.orbit.set(
      MathUtils.lerp(this.from.radius, this.to.radius, k),
      MathUtils.lerp(this.from.phi, this.to.phi, k),
      MathUtils.lerp(this.from.theta, this.to.theta, k),
    );
    c.target.lerpVectors(this.fromTarget, this.toTarget, k);
    c.object.position.setFromSpherical(this.orbit).add(c.target);
    c.update();
  }
}
