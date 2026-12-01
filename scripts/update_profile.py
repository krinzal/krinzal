import os, re, json, html, base64, urllib.parse, urllib.request
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
README=ROOT/"README.md"
SVG=ROOT/"assets/now-playing.svg"
USER="krinzal"

def get(url, headers=None):
    req=urllib.request.Request(url,headers={"User-Agent":"krinzal-profile/1.0",**(headers or {})})
    with urllib.request.urlopen(req,timeout=25) as r: return r.read()

def replace(doc,name,body):
    a=f"<!-- {name}_START -->"; b=f"<!-- {name}_END -->"
    return re.sub(re.escape(a)+r".*?"+re.escape(b),lambda _:a+"\n"+body+"\n"+b,doc,flags=re.S)

def recent_repos():
    token=os.environ["GITHUB_TOKEN"]
    headers={"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json"}
    found=[]
    seen=set()

    # GitHub's public event feed records actual pushes by this account.
    # Unlike commit search by author name, it does not depend on commit email
    # association, so newly-created repositories are picked up as well.
    events=[]
    for page in range(1,4):
        url=f"https://api.github.com/users/{USER}/events?per_page=100&page={page}"
        try:
            batch=json.loads(get(url,headers))
        except Exception:
            break
        if not batch:
            break
        events.extend(batch)
        if len(batch)<100:
            break

    for event in events:
        if event.get("type")!="PushEvent":
            continue
        actor=(event.get("actor") or {}).get("login","").lower()
        if actor!=USER.lower():
            continue

        repo=(event.get("repo") or {}).get("name","")
        if not repo or repo.lower()==f"{USER}/{USER}" or repo.lower() in seen:
            continue

        payload=event.get("payload") or {}
        commits=payload.get("commits") or []
        if not commits:
            continue

        # A push event's last commit is the newest commit in that push.
        commit=commits[-1]
        message=(commit.get("message") or "commit").splitlines()[0]
        date=event.get("created_at") or ""
        if not date:
            continue

        name=repo.split("/")[-1]
        repo_url=f"https://github.com/{repo}"
        seen.add(repo.lower())
        found.append((date,name,repo_url,message))
        if len(found)==3:
            break

    if not found:
        return "*No recent public pushes found.*"

    return "\n".join(
        f"- [{n}]({u}) <sub>{html.escape(m[:64])} · {d[:10]}</sub>"
        for d,n,u,m in found
    )

def now_playing():
    username=os.environ.get("LISTENBRAINZ_USER", USER).strip()
    token=os.environ.get("LISTENBRAINZ_TOKEN","").strip()
    headers={"Accept":"application/json"}
    if token:
        headers["Authorization"]="Token "+token

    track="not listening right now"
    artist=""
    art=""
    status="IDLE"
    playing=False

    def lb_get(endpoint):
        url="https://api.listenbrainz.org/1/"+endpoint
        return json.loads(get(url,headers))

    try:
        # The public playing-now endpoint is checked first; token is optional.
        live=lb_get("user/"+urllib.parse.quote(username,safe="")+"/playing-now")
        payload=live.get("payload",{})
        listens=payload.get("listens",[]) if isinstance(payload,dict) else []
        if listens:
            listen=listens[0]
            playing=True
            status="NOW PLAYING"
        else:
            listen=None
            status="IDLE"

        if listen:
            metadata=listen.get("track_metadata",{})
            track=metadata.get("track_name") or "unknown track"
            artist=metadata.get("artist_name") or "unknown artist"
            release=metadata.get("release_name") or ""
            mapping=metadata.get("mbid_mapping") or {}
            caa_release=mapping.get("caa_release_mbid")
            caa_id=mapping.get("caa_id")
            release_mbid=mapping.get("release_mbid")
            if caa_release and caa_id:
                art=f"https://coverartarchive.org/release/{caa_release}/{caa_id}-250.jpg"
            elif release_mbid:
                art=f"https://coverartarchive.org/release/{release_mbid}/front-250"

            # A live ListenBrainz submission may not have an MBID mapping yet.
            # Use Apple's public iTunes Search API as a fallback for cover art.
            if not art:
                term=urllib.parse.quote(f"{artist} {track} {release}".strip())
                try:
                    results=json.loads(get(f"https://itunes.apple.com/search?term={term}&entity=song&limit=8"))
                    candidates=results.get("results",[])
                    def score(x):
                        return (int((x.get("trackName","").lower()==track.lower()))*2
                                +int((x.get("artistName","").lower()==artist.lower()))*2
                                +int(bool(release) and x.get("collectionName","").lower()==release.lower()))
                    candidates.sort(key=score,reverse=True)
                    if candidates and candidates[0].get("artworkUrl100"):
                        art=candidates[0]["artworkUrl100"].replace("100x100bb","600x600bb")
                except Exception:
                    pass
        else:
            track="not listening right now"
            artist=""
    except urllib.error.HTTPError as exc:
        detail=exc.read().decode("utf-8","replace")[:100]
        status=f"LISTENBRAINZ HTTP {exc.code}"
        track=detail or "request failed"
        artist="check ListenBrainz username or token"
    except Exception as exc:
        status="LISTENBRAINZ REQUEST FAILED"
        track=str(exc)[:100] or "unknown request error"
        artist="check GitHub Actions logs"

    # Embed the artwork in the SVG itself. GitHub's image proxy may block
    # external resources referenced from inside an SVG.
    if art:
        try:
            image_bytes=get(art)
            art="data:image/jpeg;base64,"+base64.b64encode(image_bytes).decode("ascii")
        except Exception:
            art=""
    cover=f'<image href="{html.escape(art,quote=True)}" x="46" y="46" width="76" height="76" clip-path="url(#cover)"/>' if art else '<circle cx="84" cy="84" r="36" fill="#b99b62"/><circle cx="84" cy="84" r="4" fill="#171819"/>'
    svg=f'''<svg xmlns="http://www.w3.org/2000/svg" width="640" height="168" viewBox="0 0 640 168">
<defs><clipPath id="cover"><circle cx="84" cy="84" r="38"/></clipPath><style>
.vinyl{{transform-origin:84px 84px;animation:spin 9s linear infinite}}@keyframes spin{{to{{transform:rotate(360deg)}}}}
.m{{fill:#a6a6a0;font:11px monospace;letter-spacing:1.5px}}.t{{fill:#eeeae1;font:600 19px sans-serif}}.a{{fill:#b7b5af;font:14px sans-serif}}</style></defs>
<rect width="640" height="168" rx="12" fill="#191a1c" stroke="#343638"/>
<a href="https://www.last.fm/user/{USER}"><g class="vinyl"><circle cx="84" cy="84" r="56" fill="#0d0e0f" stroke="#777873"/><circle cx="84" cy="84" r="49" fill="none" stroke="#454648"/><circle cx="84" cy="84" r="43" fill="none" stroke="#454648"/>{cover}<circle cx="84" cy="84" r="3.5" fill="#eeeae1"/></g></a>
<circle cx="154" cy="54" r="4" fill="{'#9bba87' if playing else '#b99b62'}"/><text x="168" y="58" class="m">{html.escape(status)}</text>
<text x="154" y="91" class="t">{html.escape(track[:44])}</text><text x="154" y="117" class="a">{html.escape(artist[:54])}</text></svg>'''
    SVG.parent.mkdir(parents=True,exist_ok=True)
    SVG.write_text(svg,encoding="utf-8")

doc=README.read_text(encoding="utf-8")
doc=replace(doc,"LAST_WORKED_ON",recent_repos())
README.write_text(doc,encoding="utf-8")
now_playing()
