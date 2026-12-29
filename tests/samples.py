"""Checks the sample scenes: marked, not repliable, behind real scenes, inside the daily limit."""
from playwright.sync_api import sync_playwright, expect
import subprocess,time,json,sys,re
OUT="/tmp/t/L";subprocess.run(["mkdir","-p",OUT]);srv=subprocess.Popen(["npx","vite","preview","--port","4180"],stdout=subprocess.DEVNULL);time.sleep(3)
def sql(q): return subprocess.run(["psql","-h","/tmp","-p","5544","-U","postgres","-Atc",q],capture_output=True,text=True).stdout.strip()
T=[0]
def ok(n,c):
    T[0]+=1
    if not c: raise AssertionError(n)
class U:
    def __init__(s,b,name,g,w,**k):
        s.n=name;s.errs=[];s.c=b.new_context(viewport=dict(width=390,height=844),permissions=["camera","microphone","clipboard-read","clipboard-write"],**k);s.p=s.page();s.g,s.w=g,w
    def page(s):
        p=s.c.new_page();p.on("pageerror",lambda e:s.errs.append(str(e)));p.on("console",lambda m:m.type=="error" and not re.search("40[03]|422|Failed to load",m.text) and s.errs.append(m.text));p.goto("http://localhost:4180/");return p
    def b(s,n,**k): return s.p.get_by_role("button",name=n,**k)
    def shot(s,n): s.p.screenshot(path=f"{OUT}/{n}.png")
    def join(s,dob="2001-05-05"):
        p=s.p;s.b("Join with an invite").click();p.fill("#email",f"{s.n.lower()}{int(time.time()*1000)}@test.dev");s.email=p.input_value("#email");p.fill("#pw","short");s.b("Make account").click();expect(p.locator(".err")).to_be_visible();p.fill("#pw","correct-horse-9");s.b("Make account").click()
        p.fill("#name",s.n);p.fill("#dob",dob);p.fill("#city","Pune");s.b("Continue").click();s.b(s.g,exact=True).click();s.b(s.w,exact=True).click();s.b("Continue").click();p.fill("#invite","nope")
        for i in(1,2,3): p.check(f"#ok{i}")
        s.b("Agree and join").click()
    def join2(s): expect(s.p.locator(".err")).to_contain_text("invite");s.p.fill("#invite","pilot");s.b("Agree and join").click()
    def record(s,face,secs=3):
        s.p.locator(".signs button").first.click();s.p.get_by_label("Start recording").click(timeout=15000);s.p.wait_for_timeout(secs*1000)
        if secs<15: s.p.get_by_label("Stop recording").click()
        expect(s.b("Post scene")).to_be_disabled();s.b(face).click();s.p.wait_for_timeout(400);s.b("Post scene").click();expect(s.p.locator(".tabs")).to_be_visible(timeout=20000)
    def tab(s,n): s.p.locator(".tabs").get_by_role("button",name=n).click()
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--no-sandbox"])
    a=U(b,"Asha","Woman","Men");a.join();a.join2();a.record("Show my face");m=U(b,"Bilal","Man","Women");m.join();m.join2();m.record("Show my face")
    cards=m.p.locator(".card[data-id]:not(.end)");expect(cards).to_have_count(20,timeout=9000);ok("all samples say so",m.p.locator(".who strong",has_text="Sample").count()==20);ok("no replies to samples",m.p.get_by_role("button",name=re.compile("Reply to")).count()==0)
    m.p.wait_for_function("document.querySelector('.card.on video')?.currentTime>0.3");m.p.wait_for_timeout(900);m.p.add_style_tag(content=".toast{visibility:hidden}");m.shot("30sample");expect(m.p.locator(".count")).to_have_text("1 of 20")
    sql("update scenes set status='live'");m.p.reload();expect(cards.first).to_be_visible(timeout=9000);ok("real person comes first",cards.first.get_attribute("aria-label").startswith("Asha"));ok("still 20 in all",cards.count()==19);m.p.wait_for_timeout(1500);expect(m.p.locator(".count")).to_have_text("2 of 20")
    ok("samples never reach the server",sql("select count(*) from lineup where seen")in("0","1"))
    m.p.locator(".card").nth(1).scroll_into_view_if_needed();m.p.wait_for_timeout(1200);m.b("Answer this one yourself").nth(0).click();expect(m.p.get_by_label("Start recording")).to_be_visible(timeout=15000);m.shot("31answer")
    m.p.reload();expect(cards.first).to_be_visible(timeout=9000)
    for i in range(20): m.p.locator(".card").nth(i).evaluate("e=>e.scrollIntoView()") if i<m.p.locator(".card").count() else None;m.p.wait_for_timeout(1500)
    print("after",m.p.locator(".count").inner_text(),m.p.locator(".card").count(),m.p.locator(".end h2").inner_text());expect(m.p.locator(".count")).to_have_text("20 of 20");expect(m.p.locator(".end h2")).to_contain_text("That's your 20");m.shot("32end")
    sql("update settings set value='false' where key='review_required'");c=U(b,"Chitra","Woman","Men");c.join();c.join2();c.record("Reveal on match");ok("goes up unreviewed",sql("select status from scenes order by created_at desc limit 1")=="live");expect(c.p.get_by_text("Your scene is up")).to_be_visible()
    E={u.n:u.errs for u in(a,m,c) if u.errs};print("samples passed,",T[0],"checks. page errors:",E);b.close();sys.exit(1 if E else 0)
except Exception as x:
    import traceback;tb=traceback.extract_tb(x.__traceback__);print("FAIL line",[t.lineno for t in tb if "walk" in t.filename],str(x)[:700])
    for u in [v for v in globals().values() if isinstance(v,U)]:
        try: u.shot("fail_"+u.n);print(u.n,u.errs)
        except Exception: pass
    sys.exit(1)
finally: srv.kill();subprocess.run("pkill -f 'vite preview --port 4180'",shell=True)
