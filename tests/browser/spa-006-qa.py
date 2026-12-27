"""Optional Apple Silicon visual/perf evidence runner; uses the packaged Scene Lab."""
import argparse
import contextlib
import functools
import http.server
import json
import shutil
import subprocess
import sys
import tempfile
import threading
from pathlib import Path
from urllib.parse import urlencode

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
TIERS = ("ULTRA", "HIGH", "MEDIUM", "LOW")
BASE = dict(composition="zen-stack", quality="HIGH", camera="CINEMATIC", clean=1)
GPU = """async ({count, ripple}) => {
  const app=window.__sceneLab.boot.app, gl=app.host.renderer.getContext();
  const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) return {measured:false,reason:'extension unavailable'};
  const pending=[], samples=[]; let current=null, submitted=0, disjoint=false, failed=null;
  const original=app.host.render; const start=performance.now();
  function poll(){
    if(gl.getParameter(ext.GPU_DISJOINT_EXT)) disjoint=true;
    for(let i=pending.length-1;i>=0;i--){
      const q=pending[i];
      if(gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)){
        samples.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
        gl.deleteQuery(q);pending.splice(i,1);
      }
    }
  }
  let lastRipple=-Infinity;
  const off=app.addFrameTask(frame=>{
    if(ripple && frame.elapsed-lastRipple>1.3){app.testRipple();lastRipple=frame.elapsed;}
    poll();
    if(current || submitted>=count || pending.length>=4 || disjoint || failed)return;
    try{current=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,current);}
    catch(e){failed=String(e);if(current)gl.deleteQuery(current);current=null;}
  });
  app.host.render=function(...args){
    try{return original.apply(this,args);}
    finally{
      if(current){try{gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push(current);submitted++;}
        catch(e){failed=String(e);gl.deleteQuery(current);}current=null;}
    }
  };
  const initialPasses=app.getSnapshot().world.waterDiagnostics?.reflectionPasses ?? 0;
  try{
    while(performance.now()-start<6500&&!disjoint&&!failed&&(submitted<count||pending.length)){
      await new Promise(resolve=>setTimeout(resolve,35));poll();
    }
  }finally{
    off();app.host.render=original;
    if(current){try{gl.endQuery(ext.TIME_ELAPSED_EXT);}catch{}gl.deleteQuery(current);}
    for(const q of pending)gl.deleteQuery(q);
  }
  if(disjoint||failed||!samples.length)return {measured:false,reason:failed|| (disjoint?'disjoint':'no valid query result'),samples:samples.length};
  samples.sort((a,b)=>a-b);
  return {measured:true,samples:samples.length,medianMs:samples[Math.floor(samples.length/2)],
    p95Ms:samples[Math.ceil(.95*samples.length)-1],maxMs:samples.at(-1),
    reflectionPasses: (app.getSnapshot().world.waterDiagnostics?.reflectionPasses ?? 0)-initialPasses,
    scope:'all GPU commands of one FrameLoop frame, including offscreen reflection + main render'};
}"""
PACING = """async ({duration,ripple}) => {
  const app=window.__sceneLab.boot.app, intervals=[];const start=performance.now();
  let lastRipple=-Infinity;
  await new Promise(resolve=>{
    const off=app.addFrameTask(frame=>{
      if(ripple && frame.elapsed-lastRipple>1.3){app.testRipple();lastRipple=frame.elapsed;}
      if(frame.rawDelta>0)intervals.push(frame.rawDelta*1000);
      if(performance.now()-start>=duration){off();resolve();}
    });
  });
  const sorted=intervals.slice().sort((a,b)=>a-b);
  const avg=intervals.reduce((sum,x)=>sum+x,0)/intervals.length;
  const s=app.getSnapshot(), gl=app.host.renderer.getContext();
  const debug=gl.getExtension('WEBGL_debug_renderer_info');
  return {fps:1000/avg,avgFrameMs:avg,p95FrameMs:sorted[Math.ceil(sorted.length*.95)-1],
    samples:intervals.length,tier:s.tier,host:s.host,render:s.info.render,memory:s.info.memory,
    water:s.world.waterDiagnostics??null,flame:s.world.flameState??null,
    renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};
}"""


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


@contextlib.contextmanager
def serve(parent):
    handler = functools.partial(QuietHandler, directory=parent)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}/massage_site/dev/scene-lab/"
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


def url(base, **kwargs):
    return base + "?" + urlencode(BASE | kwargs)


def prepare(page, address):
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    response = page.goto(address)
    assert response and response.ok, address
    page.wait_for_load_state("networkidle")
    page.wait_for_function(
        "() => window.__sceneLab?.getState().status === 'ready'", timeout=25000
    )
    page.add_style_tag(content="#btn-exit-clean{display:none!important}")
    assert page.locator("canvas").count() == 1
    assert not page.evaluate("document.documentElement.scrollWidth > innerWidth")
    return errors


def measure(browser, base, tier, dpr, settings, label, ripple=False):
    context = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=dpr)
    page = context.new_page()
    try:
        errors = prepare(page, url(base, quality=tier, **settings))
        page.wait_for_timeout(2000)
        pacing = page.evaluate(PACING, {"duration": 5000, "ripple": ripple})
        gpu = page.evaluate(GPU, {"count": 48, "ripple": ripple})
        if not gpu.get("measured") and gpu.get("reason") == "disjoint":
            first_gpu = gpu
            page.wait_for_timeout(500)
            gpu = page.evaluate(GPU, {"count": 48, "ripple": ripple})
            gpu["retryAfterDisjoint"] = first_gpu
        assert not errors, errors
        return dict(case=label, requestedDpr=dpr, settings=settings, pacing=pacing, gpu=gpu)
    finally:
        context.close()


def shoot(browser, base, out, file, width, height, settings, *, ripple=False, mobile=False, freeze=False):
    context = browser.new_context(viewport={"width": width, "height": height},
                                  device_scale_factor=1, is_mobile=mobile, has_touch=mobile)
    page = context.new_page()
    try:
        errors = prepare(page, url(base, **settings))
        page.wait_for_timeout(500)
        if freeze:
            page.evaluate("""() => {
              const app=window.__sceneLab.boot.app;
              app.setPaused(true);app.world.setMotionEnabled(false);
              app.setCameraProgress(0);app.setCameraMode('CINEMATIC',{immediate:true});
              app.requestRender();
            }""")
        if ripple:
            assert page.evaluate("window.__sceneLab.boot.testRipple()")
            page.wait_for_timeout(650)
        page.screenshot(path=str(out / file))
        state = page.evaluate("""() => {let s=window.__sceneLab.getState();return {
          quality:s.tier,camera:s.cameraMode,host:s.host,candle:s.world.candle,
          water:s.world.waterDiagnostics,flame:s.world.flameState,info:s.info};}""")
        assert not errors, errors
        return dict(file=file, viewport=[width, height], errors=errors, state=state)
    finally:
        context.close()


def point_on_water(page):
    return page.evaluate("""() => {
      const a=window.__sceneLab.boot.app, r=a.domElement.getBoundingClientRect();
      const detail=a.getSnapshot().cameraMode==='WATER';
      return [r.left+r.width*(detail ? .68 : .13),r.top+r.height*(detail ? .76 : .80)];
    }""")


def record(browser, base, out, name, width, height, settings, duration, *, ripple=False, mobile=False):
    with tempfile.TemporaryDirectory(prefix="spa006-video-") as tmp:
        context = browser.new_context(
            viewport={"width": width, "height": height}, device_scale_factor=1,
            is_mobile=mobile, has_touch=mobile, record_video_dir=tmp,
            record_video_size={"width": width, "height": height},
        )
        page = context.new_page()
        video = page.video
        ripple_events = None
        try:
            errors = prepare(page, url(base, **settings))
            page.wait_for_timeout(800)
            if ripple:
                before = page.evaluate("window.__sceneLab.getState().world.waterDiagnostics.rippleEvents")
                for _ in range(3):
                    x, y = point_on_water(page)
                    assert 0 < x < width and 0 < y < height, (x, y)
                    page.mouse.click(x, y)
                    page.wait_for_timeout(2800)
                after = page.evaluate("window.__sceneLab.getState().world.waterDiagnostics.rippleEvents")
                assert after >= before + 3, (before, after)
                ripple_events = after - before
                page.wait_for_timeout(1200)
            else:
                page.wait_for_timeout(duration * 1000)
            assert not errors, errors
        finally:
            context.close()
        source = video.path()
        ffmpeg = shutil.which("ffmpeg")
        if ffmpeg:
            subprocess.run([ffmpeg, "-y", "-v", "error", "-ss", "1.5", "-i", str(source),
                            "-t", str(duration), "-an", "-c:v", "libvpx-vp9", "-crf", "32",
                            "-b:v", "0", "-deadline", "realtime", "-cpu-used", "4",
                            str(out / name)], check=True)
        else:
            shutil.copyfile(source, out / name)
        return dict(file=name, viewport=[width, height], camera=settings.get("camera","CINEMATIC"),
                    errors=errors, rippleEvents=ripple_events, bytes=(out / name).stat().st_size)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--baseline", type=Path, help="directory containing SPA-004B massage_site package")
    parser.add_argument("--browser", type=Path, help="existing Chromium headless binary")
    parser.add_argument("--mode", choices=("visual", "perf", "all"), default="all")
    parser.add_argument("--case", help="optional single performance case label")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    qa = dict(task="SPA-006", checks=[], videos=[])
    metrics = dict(task="SPA-006", measurements=[])
    with tempfile.TemporaryDirectory(prefix="spa006-evidence-") as parent:
        dest = Path(parent) / "massage_site"
        subprocess.run([sys.executable, str(ROOT / "scripts/package_scene_lab.py"), str(dest)], check=True)
        subprocess.run([sys.executable, str(ROOT / "scripts/check_site.py"), "--allow-dev", str(dest)], check=True)
        with serve(parent) as base, sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, executable_path=str(args.browser) if args.browser else None,
                                         args=["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"])
            qa["browser"] = metrics["browser"] = browser.version
            try:
                if args.mode in ("visual", "all"):
                    if args.baseline:
                        with serve(args.baseline) as old:
                            qa["checks"].append(shoot(browser,old,args.out,"baseline-frozen.png",1672,941,dict(quality="ULTRA"),freeze=True))
                        qa["checks"].append(shoot(browser,base,args.out,"stones-only-frozen.png",1672,941,dict(quality="ULTRA",candle=0,water=0),freeze=True))
                    cases = [
                        ("02-candle.png", 1672, 941, dict(camera="CANDLE", flameIntensity=0), False, False),
                        ("03-flame-detail.png", 1672, 941, dict(camera="CANDLE", quality="ULTRA"), False, False),
                        ("04-candle-lighting.png", 1672, 941, dict(water=0), False, False),
                        ("05-water.png", 1672, 941, dict(candle=0), False, False),
                        ("06-water-reflections.png", 1672, 941, dict(camera="WATER", quality="ULTRA"), False, False),
                        ("07-ripples.png", 1672, 941, dict(camera="WATER"), True, False),
                        ("08-final-desktop.png", 1672, 941, dict(quality="ULTRA"), False, False),
                        ("09-final-mobile.png", 390, 844, dict(camera="MOBILE"), False, True),
                        ("09b-final-mobile-430.png", 430, 932, dict(camera="MOBILE"), False, True),
                    ]
                    cases.extend((f"tier-{tier.lower()}.png", 1280, 800, dict(quality=tier), False, False) for tier in TIERS)
                    for file, width, height, config, ripple, mobile in cases:
                        qa["checks"].append(shoot(browser, base, args.out, file, width, height, config, ripple=ripple, mobile=mobile))
                        print("Captured", file, flush=True)
                    for name, width, height, config, duration, ripple, mobile in [
                        ("01-cinematic-full-scene.webm",1280,720,dict(quality="HIGH"),25,False,False),
                        ("02-candle-macro.webm",1280,720,dict(camera="CANDLE",quality="ULTRA"),9,False,False),
                        ("03-water-reflections.webm",1280,720,dict(camera="WATER"),9,False,False),
                        ("04-interactive-ripples.webm",1280,720,dict(camera="WATER"),9,True,False),
                        ("05-mobile-preview.webm",390,844,dict(camera="MOBILE"),9,False,True),
                    ]:
                        qa["videos"].append(record(browser,base,args.out,name,width,height,config,duration,ripple=ripple,mobile=mobile))
                        print("Recorded",name,flush=True)
                if args.mode in ("perf", "all"):
                    jobs = [(base,tier,dpr,{},"full",False) for dpr in (1,2) for tier in TIERS]
                    ablations = [
                        ("stones",dict(candle=0,water=0),False),
                        ("wax",dict(water=0,flameIntensity=0,lightIntensity=0),False),
                        ("flame",dict(water=0,lightIntensity=0),False),
                        ("flame-light",dict(water=0),False),
                        ("water-no-reflections",dict(candle=0,reflectionStrength=0),False),
                        ("water-only",dict(candle=0),False),
                        ("all-no-reflections",dict(reflectionStrength=0),False),
                        ("analytic",dict(reflectionQuality="ANALYTIC"),False),
                        ("full-ripples",{},True),
                    ]
                    jobs.extend((base,"HIGH",2,s,label,ripple) for label,s,ripple in ablations)
                    if args.baseline:
                        with serve(args.baseline) as old:
                            for dpr in (1,2):
                                for tier in TIERS:
                                    row=measure(browser,old,tier,dpr,{},"SPA-004B",False)
                                    metrics["measurements"].append(row)
                                    print(json.dumps(row),flush=True)
                    for endpoint,tier,dpr,settings,label,ripple in jobs:
                        if args.case and args.case != label:
                            continue
                        row=measure(browser,endpoint,tier,dpr,settings,label,ripple)
                        metrics["measurements"].append(row)
                        print(json.dumps(row),flush=True)
            finally:
                browser.close()
                if args.mode in ("visual","all"):
                    (args.out/"browser-qa.json").write_text(json.dumps(qa,indent=2))
                if args.mode in ("perf","all"):
                    (args.out/"performance.json").write_text(json.dumps(metrics,indent=2))


if __name__ == "__main__":
    main()
