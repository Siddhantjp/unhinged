"""Two real people and a reviewer use the app from joining to deleting their accounts, against the local back end."""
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
    a=U(b,"Asha","Woman","Men");m=U(b,"Bilal","Man","Women");a.p.wait_for_timeout(600);a.shot("01hello")
    a.join();a.shot("02join");a.join2();a.p.wait_for_timeout(500);a.shot("03q");a.record("Reveal on match");a.shot("04posted")
    ok("waits for review",sql("select status from scenes")=="pending");ok("both files stored",sql("select count(*) from storage.objects")=="2")
    m.join();m.join2();m.record("Show my face",16);ok("16 s recording stopped itself",sql("select count(*) from scenes where status='pending'")=="2")
    expect(m.p.locator(".end h2")).to_contain_text("seen everyone");m.shot("05empty")
    # reviewer
    r=U(b,"Rev","Woman","Men");r.join();r.join2();sql("insert into admins select id from profiles where name='Rev'");r.record("Show my face");r.p.reload();r.tab("You");r.b("Review desk").click();r.p.wait_for_timeout(1500);r.shot("06desk");expect(r.b("Approve")).to_have_count(3)
    for i in range(3): r.b("Approve").first.click();expect(r.b("Approve")).to_have_count(2-i)
    # feed
    m.b("Check again").click();m.p.wait_for_timeout(1500);ids=m.p.locator(".card[data-id]:not(.end)");ok("Bilal is dealt two women",ids.count()==2);m.p.wait_for_function("document.querySelector('.card.on video')?.currentTime>0");m.shot("07feed")
    m.p.evaluate("[...document.querySelectorAll('.card')].find(c=>c.ariaLabel.startsWith('Asha')).scrollIntoView()");m.p.wait_for_timeout(1500);src=m.p.locator(".card.on video").get_attribute("src");ok("she is blurred to him","/blur" in src)
    expect(m.b("Reply to Asha")).to_be_enabled();m.p.evaluate("document.dispatchEvent(new Event('visibilitychange'))");m.p.wait_for_timeout(700);m.b("Reply to Asha").click();m.p.fill("#reply","text me on 98765 43210");m.b("Send reply").click();expect(m.p.locator(".err")).to_contain_text("contact details");m.p.fill("#reply","Counterpoint: that is a gift, not an ick");m.shot("08reply");m.b("Send reply").click();expect(m.b("Reply sent")).to_be_disabled()
    m.b("Questions").click();m.p.locator(".pick").get_by_text("honest rishta").click();m.b("Show 1 question").click();expect(m.p.locator(".end h2")).to_contain_text("No more of these");m.b("Show every question").click();m.p.wait_for_timeout(800)
    # accept
    a.p.evaluate("document.dispatchEvent(new Event('visibilitychange'))");a.tab("Replies");expect(a.p.locator(".ask")).to_be_visible(timeout=20000);a.p.wait_for_timeout(1200);a.shot("09incoming");a.b("Accept").click();expect(a.p.locator(".chat")).to_be_visible();expect(a.p.locator(".them")).to_contain_text("gift, not an ick")
    m.p.evaluate("document.dispatchEvent(new Event('visibilitychange'))");m.tab("Replies");m.p.locator(".rows button").first.click(timeout=20000);src=m.p.locator(".face video").get_attribute("src",timeout=9000);ok("face opens on match","/clear" in src)
    SECRET="Meet me at the third bookshop \U0001F525 शनिवार";a.p.fill("#msg",SECRET);a.b("Send",exact=True).click();expect(m.p.locator(".them")).to_contain_text(SECRET,timeout=9000);m.p.fill("#msg","I'll bring momos");m.p.keyboard.press("Enter");expect(a.p.locator(".them").last).to_contain_text("momos",timeout=9000)
    a.shot("10first")
    for i in range(5): a.p.fill("#msg",f"quick {i}");a.p.keyboard.press("Enter")
    expect(m.p.locator(".them")).to_have_count(6,timeout=12000);ok("order kept",[x for x in m.p.locator(".them").all_inner_texts() if "quick" in x]==[f"quick {i}" for i in range(5)]);ok("no duplicates",a.p.locator(".me").count()==6);a.shot("10chat")
    dump=subprocess.run("pg_dump -h /tmp -p 5544 -U postgres --data-only postgres",shell=True,capture_output=True,text=True).stdout;ok("nothing readable in the whole database",all(x not in dump for x in("bookshop","momos","quick 1","शनिवार")) and "gift, not an ick" in dump);ok("7 ciphertexts",sql("select count(*) from messages")=="7")
    a.p.locator(".lockline").click();m.p.locator(".lockline").click();n1=a.p.locator(".num").inner_text(timeout=4000);a.p.wait_for_timeout(300);n1=a.p.locator(".num").inner_text();n2=m.p.locator(".num").inner_text();ok("safety numbers match",n1==n2 and len(n1)==35);a.shot("11lock");a.b("Close").click();m.b("Close").click()
    # someone tampers with a message
    sql("update messages set ct=overlay(ct placing 'AAAA' from 9) where id=(select max(id) from messages)");a.p.reload();a.tab("Replies");a.p.locator(".rows button").first.click();expect(a.p.locator(".shut")).to_have_count(1,timeout=8000)
    # offline, then retry
    a.c.set_offline(True);a.p.fill("#msg","sent offline");a.b("Send",exact=True).click();expect(a.b("Not sent")).to_be_visible(timeout=20000);a.c.set_offline(False);a.b("Not sent").click();expect(m.p.locator(".them").last).to_contain_text("sent offline",timeout=12000)
    # recovery on a second device
    a.b("Back to replies").click();a.tab("You");a.b("Show my code").click();code=a.p.locator(".num").inner_text();a.shot("12code");a.b("I've saved it").click();expect(a.b("Show my code")).to_have_count(0)
    d=U(b,"Asha","Woman","Men");d.b("Log in").click();d.p.fill("#email",a.email);d.p.fill("#pw","wrong-pass-1");d.b("Log in").click();expect(d.p.locator(".err")).to_contain_text("don't match");d.p.fill("#pw","correct-horse-9");d.b("Log in").click();d.tab("Replies");expect(d.p.locator(".note")).to_be_visible();d.shot("13locked");d.p.fill("#code","WRONG");d.b("Unlock chats").click();expect(d.p.locator(".err")).to_be_visible(timeout=9000);d.p.fill("#code",code.lower());d.b("Unlock chats").click();expect(d.p.locator(".note")).to_have_count(0,timeout=9000);d.p.locator(".rows button").first.click();expect(d.p.get_by_text("bookshop")).to_be_visible(timeout=9000)
    # lost code: start fresh, the other side is warned, old messages stay readable for him
    e=U(b,"Asha","Woman","Men");e.b("Log in").click();e.p.fill("#email",a.email);e.p.fill("#pw","correct-horse-9");e.b("Log in").click();e.tab("Replies");e.b("I don't have it").click();e.b("Start fresh").click();expect(e.p.locator(".note")).to_have_count(0,timeout=9000);e.p.locator(".rows button").first.click();expect(e.p.locator(".shut").first).to_be_visible(timeout=9000)
    m.p.evaluate("document.dispatchEvent(new Event('visibilitychange'))");expect(m.p.get_by_text("security key changed")).to_be_visible(timeout=20000);m.shot("14changed");e.p.fill("#msg","new phone, who dis");e.b("Send",exact=True).click();expect(m.p.get_by_text("who dis")).to_be_visible(timeout=12000);expect(m.p.get_by_text("bookshop")).to_be_visible();m.p.fill("#msg","still me");m.p.keyboard.press("Enter");expect(e.p.get_by_text("still me")).to_be_visible(timeout=9000)
    # report the chat with evidence
    m.p.get_by_label("Report, unmatch or block").click();m.p.locator(".sheet .tick input").check();m.b("Harassment").click();r.p.wait_for_timeout(500);r.p.reload();r.tab("You");r.b("Review desk").click();expect(r.p.locator(".ev").first).to_be_visible(timeout=9000);r.shot("15report");r.b("Nothing wrong").click();expect(r.p.get_by_text("No open reports")).to_be_visible()
    # my scene: watch, flip the face, make another
    m.b("Back to replies").click();m.tab("You");m.p.wait_for_timeout(900);m.shot("16you");m.p.locator(".tile").first.click();m.p.wait_for_timeout(900);m.shot("17watch");m.b("Hide my face").click();expect(m.b("Show my face")).to_be_visible();ok("face switched",sql("select face from scenes s join profiles p on p.id=s.owner where name='Bilal'")=="reveal");m.b("Close").click()
    m.p.locator("#pause").check();m.p.wait_for_timeout(800);ok("paused",sql("select paused from profiles where name='Bilal'")=="t");m.b("Rules and privacy").click();m.shot("18legal");m.b("Close").click();m.b("Who I see").click();m.b("Non-binary people").click();m.b("Save").click();expect(m.p.locator(".sheet")).to_have_count(0);ok("preference saved","nonbinary" in sql("select want from profiles where name='Bilal'"))
    # leave
    m.b("Delete my account").click();m.b("Delete account",exact=True).click();expect(m.b("Join with an invite")).to_be_visible(timeout=12000);ok("all of Bilal is gone",sql("select (select count(*) from profiles where name='Bilal')+(select count(*) from messages)+(select count(*) from matches)")=="0");e.p.evaluate("document.dispatchEvent(new Event('visibilitychange'))");expect(e.p.locator(".tabs")).to_be_visible(timeout=20000)
    e.tab("You");e.b("Log out").click();e.b("Log out").last.click();expect(e.b("Join with an invite")).to_be_visible()
    k=U(b,"Kid","Man","Women");k.join("2011-01-01");expect(k.p.get_by_text("Come back when you're 18")).to_be_visible();k.p.reload();expect(k.p.get_by_text("Come back when you're 18")).to_be_visible()
    # camera refused, then upload failing half way
    z=U(b,"Zoya","Woman","Men");z.join();z.join2();z.p.evaluate("()=>{navigator.mediaDevices.getUserMedia=()=>Promise.reject(new Error(1))}");z.p.locator(".signs button").first.click();expect(z.p.get_by_text("can't reach your camera")).to_be_visible();z.shot("19nocam");z.p.reload();z.p.route("**/storage/v1/object/scenes/**/blur",lambda q:q.abort());z.p.locator(".signs button").first.click();z.p.get_by_label("Start recording").click(timeout=15000);z.p.wait_for_timeout(2000);z.p.get_by_label("Stop recording").click();z.b("Reveal on match").click();z.b("Post scene").click();expect(z.p.locator(".err")).to_be_visible(timeout=15000);z.p.unroute("**/storage/v1/object/scenes/**/blur");z.b("Post scene").click();expect(z.p.locator(".tabs")).to_be_visible(timeout=15000)
    E={u.n:u.errs for u in(a,m,r,d,e,k,z) if u.errs};print("walkthrough passed,",T[0],"extra checks. page errors:",E);b.close();sys.exit(1 if E else 0)
except Exception as x:
    import traceback;tb=traceback.extract_tb(x.__traceback__);print("FAIL line",[t.lineno for t in tb if "walk" in t.filename],str(x)[:700])
    for u in [v for v in globals().values() if isinstance(v,U)]:
        try: u.shot("fail_"+u.n);print(u.n,u.errs)
        except Exception: pass
    sys.exit(1)
finally: srv.kill();subprocess.run("pkill -f 'vite preview --port 4180'",shell=True)
