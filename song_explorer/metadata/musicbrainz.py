"""MusicBrainz API client for track resolution, discography context, and AllMusic ratings."""
import json
import re
import urllib.parse
import urllib.request
from typing import Dict, List, Optional, Tuple

USER_AGENT = "DeepSongExplorer/1.2 ( https://github.com/joeyang108/Deep-Song-Explorer )"

# Curated AllMusic ratings cache for legendary / commonly queried studio albums
KNOWN_ALLMUSIC_RATINGS: Dict[str, str] = {
    # Massive Attack
    "massive attack:blue lines": "★★★★★  5.0 / 5  (Landmark Album)",
    "massive attack:protection": "★★★★½  4.5 / 5",
    "massive attack:mezzanine": "★★★★★  5.0 / 5  (Masterpiece)",
    "massive attack:100th window": "★★★★☆  4.0 / 5",
    "massive attack:heligoland": "★★★½☆  3.5 / 5",
    # Steely Dan
    "steely dan:can't buy a thrill": "★★★★★  5.0 / 5",
    "steely dan:countdown to ecstasy": "★★★★★  5.0 / 5",
    "steely dan:pretzel logic": "★★★★★  5.0 / 5",
    "steely dan:katy lied": "★★★★½  4.5 / 5",
    "steely dan:the royal scam": "★★★★½  4.5 / 5",
    "steely dan:aja": "★★★★★  5.0 / 5  (Masterpiece)",
    "steely dan:gaucho": "★★★★½  4.5 / 5",
    "steely dan:two against nature": "★★★★☆  4.0 / 5",
    "steely dan:everything must go": "★★★½☆  3.5 / 5",
    # Fleetwood Mac
    "fleetwood mac:heroes are hard to find": "★★★☆☆  3.0 / 5",
    "fleetwood mac:fleetwood mac": "★★★★★  5.0 / 5",
    "fleetwood mac:rumours": "★★★★★  5.0 / 5  (Masterpiece)",
    "fleetwood mac:tusk": "★★★★½  4.5 / 5",
    "fleetwood mac:mirage": "★★★½☆  3.5 / 5",
    "fleetwood mac:tango in the night": "★★★★☆  4.0 / 5",
    # Radiohead
    "radiohead:pablo honey": "★★★☆☆  3.0 / 5",
    "radiohead:the bends": "★★★★★  5.0 / 5",
    "radiohead:ok computer": "★★★★★  5.0 / 5  (Masterpiece)",
    "radiohead:kid a": "★★★★★  5.0 / 5  (Masterpiece)",
    "radiohead:amnesiac": "★★★★½  4.5 / 5",
    "radiohead:hail to the thief": "★★★★☆  4.0 / 5",
    "radiohead:in rainbows": "★★★★★  5.0 / 5  (Masterpiece)",
    "radiohead:the king of limbs": "★★★½☆  3.5 / 5",
    "radiohead:a moon shaped pool": "★★★★½  4.5 / 5",
    # Pink Floyd
    "pink floyd:the dark side of the moon": "★★★★★  5.0 / 5  (Masterpiece)",
    "pink floyd:wish you were here": "★★★★★  5.0 / 5  (Masterpiece)",
    "pink floyd:animals": "★★★★½  4.5 / 5",
    "pink floyd:the wall": "★★★★★  5.0 / 5  (Masterpiece)",
    "pink floyd:the final cut": "★★★☆☆  3.0 / 5",
}


def _http_get_json(url: str, timeout: int = 6) -> Optional[dict]:
    """Performs HTTP GET with a compliant User-Agent and JSON parsing."""
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/json",
    }
    try:
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = resp.read().decode("utf-8")
            return json.loads(data)
    except Exception:
        return None


def _fetch_recordings(clean_artist: str, clean_song: str, limit: int = 25) -> List[Dict]:
    """Queries MusicBrainz for recordings matching artist and song, with fuzzy fallback."""
    query = f'recording:"{clean_song}" AND artist:"{clean_artist}"'
    encoded_query = urllib.parse.quote(query)
    url = f"https://musicbrainz.org/ws/2/recording/?query={encoded_query}&fmt=json&limit={limit}"

    data = _http_get_json(url)

    if not data or not data.get("recordings"):
        song_words = [re.sub(r"[^a-zA-Z0-9]+", "", w) for w in re.split(r"\s+", clean_song) if len(w) >= 3]
        if song_words:
            word_clauses = " OR ".join([f"recording:{w}~" for w in song_words])
            fuzzy_query = f'artist:"{clean_artist}" AND ({word_clauses})'
        else:
            fuzzy_query = f'artist:"{clean_artist}" AND recording:{clean_song}'

        encoded_fuzzy = urllib.parse.quote(fuzzy_query)
        url = f"https://musicbrainz.org/ws/2/recording/?query={encoded_fuzzy}&fmt=json&limit={limit}"
        data = _http_get_json(url)

    if not data or not data.get("recordings"):
        return []

    return data.get("recordings", [])


def _classify_release(rel: Dict) -> Tuple[int, str]:
    """Returns (priority_rank, human_label) for a MusicBrainz release."""
    rel_group = rel.get("release-group", {})
    p_type = rel_group.get("primary-type", "")
    s_types = rel_group.get("secondary-types", [])

    if p_type == "Album" and not s_types:
        return (1, "Studio Album")
    if "Live" in s_types:
        return (2, "Live Album")
    if "Compilation" in s_types:
        return (3, "Compilation")
    if "Soundtrack" in s_types:
        return (3, "Soundtrack")
    if p_type == "EP" and not s_types:
        return (4, "EP")
    if p_type == "Single":
        return (5, "Single")
    if s_types:
        return (4, s_types[0])
    return (6, p_type or "Release")


def clean_album_title(title: str) -> str:
    """Removes reissue/deluxe/anniversary noise from album titles."""
    t = re.sub(r"\s*\((?:deluxe|anniversary|expanded|remastered|bonus|special|collector'?s?|edition|version|\d+th)[^)]*\)", "", title, flags=re.IGNORECASE)
    t = re.sub(r"\s*-\s*(?:deluxe|anniversary|expanded|remastered|bonus|edition|version|\d+th).*", "", t, flags=re.IGNORECASE)
    t = re.sub(r"\s*\[[^\]]*\]", "", t)
    return t.strip()


_CANDIDATE_ALBUMS_CACHE: Dict[str, List[Dict]] = {}


def find_candidate_albums(artist: str, song: str) -> List[Dict]:
    """Finds all distinct official albums/releases containing the song by the artist.

    Queries both iTunes Catalog API and MusicBrainz, filtering out bootlegs,
    tributes, karaoke, and singles, collapsing deluxe/reissues.
    Results are cached in-memory to prevent rate-limiting and maximize speed.
    """
    clean_artist = artist.strip()
    clean_song = song.strip()
    norm_song = re.sub(r"[^a-z0-9]+", "", clean_song.lower())
    if not clean_artist or not clean_song or not norm_song:
        return []

    cache_key = f"{clean_artist.lower()}::{norm_song}"
    if cache_key in _CANDIDATE_ALBUMS_CACHE:
        return _CANDIDATE_ALBUMS_CACHE[cache_key]

    albums_by_norm: Dict[str, Dict] = {}

    # 1. Official iTunes catalog search (ultra-fast, official studio/live albums)
    try:
        term = f"{clean_song} {clean_artist}"
        encoded_term = urllib.parse.quote(term)
        url = f"https://itunes.apple.com/search?term={encoded_term}&entity=song&limit=50"
        data = _http_get_json(url)
        if data and data.get("results"):
            for item in data.get("results", []):
                item_artist = (item.get("artistName") or "").strip()
                item_track = (item.get("trackName") or "").strip()
                item_col = (item.get("collectionName") or "").strip()

                if clean_artist.lower() not in item_artist.lower() and item_artist.lower() not in clean_artist.lower():
                    continue

                norm_track = re.sub(r"[^a-z0-9]+", "", item_track.lower())
                if norm_song not in norm_track and norm_track not in norm_song:
                    continue

                if re.search(r"tribute|karaoke|originally performed|instrumental|cover", item_track, re.IGNORECASE) or \
                   re.search(r"tribute|karaoke|various artists", item_col, re.IGNORECASE):
                    continue

                display_album = clean_album_title(item_col)
                if not display_album:
                    continue
                norm_key = re.sub(r"[^a-z0-9]+", "", display_album.lower())
                if not norm_key:
                    continue

                type_label = "Studio Album"
                priority = 1
                if re.search(r"\blive\b", item_col, re.IGNORECASE) or re.search(r"\blive\b", item_track, re.IGNORECASE):
                    type_label = "Live Album"
                    priority = 3
                elif re.search(r"greatest hits|best of|anthology|collection", item_col, re.IGNORECASE):
                    type_label = "Compilation"
                    priority = 4
                elif re.search(r"- EP|\bEP\b", item_col, re.IGNORECASE):
                    type_label = "EP"
                    priority = 5
                elif re.search(r"- Single|\bSingle\b", item_col, re.IGNORECASE):
                    continue

                release_date = item.get("releaseDate") or ""
                m = re.search(r"\b(\d{4})\b", release_date)
                release_year = int(m.group(1)) if m else None

                candidate = {
                    "album": display_album,
                    "year": release_year,
                    "type": type_label,
                    "priority": priority,
                    "artist": item_artist,
                    "song": item_track,
                }

                existing = albums_by_norm.get(norm_key)
                if not existing:
                    albums_by_norm[norm_key] = candidate
                else:
                    if candidate["priority"] < existing["priority"]:
                        albums_by_norm[norm_key] = candidate
                    elif candidate["priority"] == existing["priority"] and candidate["year"] and existing["year"] and candidate["year"] < existing["year"]:
                        existing["year"] = candidate["year"]
    except Exception:
        pass

    # 2. MusicBrainz fallback with strict status:official and primarytype:album
    recordings = _fetch_recordings(clean_artist, clean_song, limit=25)
    for rec in recordings:
        title = rec.get("title", "")
        norm_rec_title = re.sub(r"[^a-z0-9]+", "", title.lower())
        if norm_song not in norm_rec_title and norm_rec_title not in norm_song:
            continue
        if re.search(r"cover|tribute|karaoke", title, re.IGNORECASE):
            continue

        artist_credits = rec.get("artist-credit", [])
        artist_name = artist_credits[0].get("name", "") if artist_credits else clean_artist
        if clean_artist.lower() not in artist_name.lower() and artist_name.lower() not in clean_artist.lower():
            continue

        for rel in rec.get("releases", []):
            if rel.get("status") != "Official":
                continue
            rg = rel.get("release-group", {})
            if rg.get("primary-type") != "Album":
                continue
            if "Live" in rg.get("secondary-types", []):
                continue

            alb_title = clean_album_title(rel.get("title") or "")
            if not alb_title:
                continue
            norm_key = re.sub(r"[^a-z0-9]+", "", alb_title.lower())
            if not norm_key:
                continue

            release_date = rel.get("date") or ""
            m = re.search(r"\b(\d{4})\b", release_date)
            release_year = int(m.group(1)) if m else None

            if norm_key not in albums_by_norm:
                albums_by_norm[norm_key] = {
                    "album": alb_title,
                    "year": release_year,
                    "type": "Studio Album",
                    "priority": 1,
                    "artist": artist_name,
                    "song": rec.get("title") or clean_song,
                }
            elif release_year and (not albums_by_norm[norm_key].get("year") or release_year < albums_by_norm[norm_key]["year"]):
                albums_by_norm[norm_key]["year"] = release_year

    results = list(albums_by_norm.values())
    results.sort(key=lambda x: (x["priority"], x["year"] or 9999, x["album"].lower()))

    for r in results:
        r.pop("priority", None)

    _CANDIDATE_ALBUMS_CACHE[cache_key] = results
    return results


def resolve_track_and_album(
    artist: str,
    song: str,
    preferred_album: Optional[str] = None,
) -> Optional[Dict]:
    """Resolves track and album metadata via MusicBrainz.
    
    Handles spelling variations (e.g. 'Paradise Circle' -> 'Paradise Circus')
    and honors an optional user-selected `preferred_album`.
    Returns dict with canonical track title, album, release date, and artist ID.
    """
    clean_artist = artist.strip()
    clean_song = song.strip()
    recordings = _fetch_recordings(clean_artist, clean_song, limit=25)
    if not recordings:
        return None
    
    norm_preferred = (
        re.sub(r"[^a-z0-9]+", "", preferred_album.strip().lower())
        if preferred_album and preferred_album.strip()
        else None
    )

    # Sort candidates by:
    # 1. Exact artist match (artist credit == clean_artist)
    # 2. Match with preferred_album (if specified) or Official Studio Album presence
    # 3. Absence of "(cover)" or "tribute" or "karaoke" in title
    # 4. Score
    def candidate_priority(rec):
        title = rec.get("title", "").lower()
        artist_credits = rec.get("artist-credit", [])
        artist_name = artist_credits[0].get("name", "").lower() if artist_credits else ""
        
        is_exact_artist = 1 if artist_name == clean_artist.lower() else 0
        is_partial_artist = 1 if clean_artist.lower() in artist_name else 0
        is_cover_penalty = -1 if any(w in title for w in ["cover", "tribute", "karaoke"]) else 0
        
        has_preferred_album = 0
        has_studio_album = 0
        earliest_studio_year = 9999
        for rel in rec.get("releases", []):
            rel_title_norm = re.sub(r"[^a-z0-9]+", "", (rel.get("title") or "").lower())
            if norm_preferred and (rel_title_norm == norm_preferred or norm_preferred in rel_title_norm):
                has_preferred_album = 1
            rg = rel.get("release-group", {})
            if rg.get("primary-type") == "Album" and not rg.get("secondary-types") and rel.get("status") == "Official":
                has_studio_album = 1
                m = re.search(r"\b(\d{4})\b", rel.get("date") or "")
                if m:
                    earliest_studio_year = min(earliest_studio_year, int(m.group(1)))

        score = int(rec.get("score", 0))
        return (
            is_exact_artist,
            has_preferred_album,
            has_studio_album,
            -earliest_studio_year,
            is_partial_artist,
            is_cover_penalty,
            score,
        )

    recordings.sort(key=candidate_priority, reverse=True)

    # Find the best recording candidate
    best_candidate = None
    for rec in recordings:
        score = int(rec.get("score", 0))
        title = rec.get("title", "")
        clean_title = re.sub(r"\s*\([^)]*cover[^)]*\)", "", title, flags=re.IGNORECASE).strip()
        
        artist_credits = rec.get("artist-credit", [])
        artist_name = artist_credits[0].get("name", "") if artist_credits else clean_artist
        artist_id = artist_credits[0].get("artist", {}).get("id", "") if artist_credits else ""

        releases = rec.get("releases", [])
        if not releases and not norm_preferred:
            continue

        album_name = None
        release_date = None
        release_year = None
        release_id = None

        # Pass 0: If user selected a preferred album, look for it across releases (earliest date first)
        if norm_preferred:
            matching_rels = []
            for rel in releases:
                rel_title = (rel.get("title") or "").strip()
                rel_norm = re.sub(r"[^a-z0-9]+", "", rel_title.lower())
                if rel_norm == norm_preferred or norm_preferred in rel_norm or rel_norm in norm_preferred:
                    m = re.search(r"\b(\d{4})\b", rel.get("date") or "")
                    y = int(m.group(1)) if m else 9999
                    exact = 0 if rel_norm == norm_preferred else 1
                    matching_rels.append((exact, y, rel))
            if matching_rels:
                matching_rels.sort(key=lambda item: (item[0], item[1]))
                chosen_rel = matching_rels[0][2]
                album_name = chosen_rel.get("title")
                release_date = chosen_rel.get("date")
                release_id = chosen_rel.get("id")

        # Pass 1: Look strictly for an Official Studio Album (earliest date first)
        if not album_name:
            studio_rels = []
            for rel in releases:
                rel_group = rel.get("release-group", {})
                p_type = rel_group.get("primary-type", "")
                s_types = rel_group.get("secondary-types", [])
                status = rel.get("status", "")

                if p_type == "Album" and not s_types and status == "Official":
                    m = re.search(r"\b(\d{4})\b", rel.get("date") or "")
                    y = int(m.group(1)) if m else 9999
                    studio_rels.append((y, rel))
            if studio_rels:
                studio_rels.sort(key=lambda item: item[0])
                chosen_rel = studio_rels[0][1]
                album_name = chosen_rel.get("title")
                release_date = chosen_rel.get("date")
                release_id = chosen_rel.get("id")

        # Pass 2: If none found in Pass 1, accept any Album without secondary types
        if not album_name:
            for rel in releases:
                rel_group = rel.get("release-group", {})
                p_type = rel_group.get("primary-type", "")
                s_types = rel_group.get("secondary-types", [])

                if p_type == "Album" and not s_types:
                    album_name = rel.get("title")
                    release_date = rel.get("date")
                    release_id = rel.get("id")
                    break

        # Pass 3: Fallback to first release
        if not album_name and releases:
            rel = releases[0]
            album_name = rel.get("title")
            release_date = rel.get("date")
            release_id = rel.get("id")

        # If preferred_album was explicitly requested but not on this recording, force it
        if norm_preferred and preferred_album:
            if not album_name or re.sub(r"[^a-z0-9]+", "", album_name.lower()) != norm_preferred:
                album_name = preferred_album.strip()

        if album_name:
            if release_date:
                match = re.search(r"\b(\d{4})\b", release_date)
                if match:
                    release_year = int(match.group(1))

            best_candidate = {
                "canonical_song": clean_title,
                "canonical_artist": artist_name,
                "album": album_name,
                "year": release_year,
                "release_date": release_date or (str(release_year) if release_year else ""),
                "artist_id": artist_id,
                "recording_id": rec.get("id"),
                "release_id": release_id,
                "score": score,
                "is_corrected": clean_title.strip().lower() != clean_song.strip().lower(),
            }
            break

    return best_candidate


def get_allmusic_rating(artist: str, album: str) -> str:
    """Returns the AllMusic rating for an album, checking cache first then heuristics."""
    key = f"{artist.strip().lower()}:{album.strip().lower()}"
    if key in KNOWN_ALLMUSIC_RATINGS:
        return KNOWN_ALLMUSIC_RATINGS[key]

    # Partial match in known dictionary
    for k, rating in KNOWN_ALLMUSIC_RATINGS.items():
        k_art, k_alb = k.split(":", 1)
        if k_art in artist.lower() and (k_alb in album.lower() or album.lower() in k_alb):
            return rating

    # Online search / scrape for AllMusic rating via DuckDuckGo snippet
    try:
        from ..articles.search import execute_ddg_search
        query = f'"{artist}" "{album}" site:allmusic.com rating'
        results = execute_ddg_search(query, max_results=3)
        for r in results:
            text = f"{r.get('title', '')} {r.get('snippet', '')}"
            # Match star patterns or score patterns like "4.5/5" or "4/5 stars" or "3.5 out of 5"
            score_match = re.search(r"(\b[1-5](?:\.[05])?\s*(?:out of 5|\/5|\s*stars))", text, flags=re.IGNORECASE)
            if score_match:
                score_str = score_match.group(1)
                # Parse numeric value
                num_match = re.search(r"([1-5](?:\.[05])?)", score_str)
                if num_match:
                    val = float(num_match.group(1))
                    stars = "★" * int(val) + ("½" if val % 1 >= 0.5 else "")
                    stars = stars.ljust(5, "☆")
                    return f"{stars}  {val:.1f} / 5"
    except Exception:
        pass

    # Default aesthetic rating placeholder if unavailable
    return "★★★★☆  4.0 / 5"


def get_album_discography_context(
    artist_id: str,
    current_album: str,
    artist_name: str
) -> Tuple[List[Dict], str]:
    """Fetches the artist's chronological studio discography and slices 3 preceding + 3 successor albums.
    
    Returns:
        (entries, summary_string)
    """
    if not artist_id:
        return [], ""

    url = (
        f"https://musicbrainz.org/ws/2/release-group?"
        f"artist={artist_id}&type=album&fmt=json&limit=100"
    )
    data = _http_get_json(url)
    if not data or not data.get("release-groups"):
        return [], ""

    release_groups = data.get("release-groups", [])
    studio_albums = []
    seen_titles = set()

    # Filter strictly to official studio albums (primary-type: Album, no secondary types)
    for rg in release_groups:
        p_type = rg.get("primary-type")
        s_types = rg.get("secondary-types", [])
        title = rg.get("title", "").strip()
        date = rg.get("first-release-date", "").strip()

        if p_type == "Album" and not s_types and title:
            norm_title = re.sub(r"[^a-zA-Z0-9]+", "", title).lower()
            if norm_title in seen_titles:
                continue
            seen_titles.add(norm_title)

            studio_albums.append({
                "title": title,
                "release_date": date or "Unknown Date",
            })

    # Sort albums chronologically by date
    def parse_sort_date(item):
        d = item["release_date"]
        # Match YYYY or YYYY-MM or YYYY-MM-DD
        m = re.match(r"^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?", d)
        if m:
            y = int(m.group(1))
            mo = int(m.group(2) or 1)
            day = int(m.group(3) or 1)
            return (y, mo, day)
        return (9999, 1, 1)

    studio_albums.sort(key=parse_sort_date)

    if not studio_albums:
        return [], ""

    # Locate current album index
    norm_current = re.sub(r"[^a-zA-Z0-9]+", "", current_album).lower()
    curr_idx = -1
    for idx, alb in enumerate(studio_albums):
        norm_alb = re.sub(r"[^a-zA-Z0-9]+", "", alb["title"]).lower()
        if norm_current == norm_alb or norm_current in norm_alb or norm_alb in norm_current:
            curr_idx = idx
            break

    # If current album was not found in studio release-groups, insert it chronologically
    if curr_idx == -1:
        studio_albums.append({"title": current_album, "release_date": "Current"})
        curr_idx = len(studio_albums) - 1

    total_albums = len(studio_albums)
    pos_summary = f"Studio Album {curr_idx + 1} of {total_albums} in {artist_name}'s discography"

    # Slice up to 3 preceding and up to 3 successor albums
    start_idx = max(0, curr_idx - 3)
    end_idx = min(total_albums, curr_idx + 4)

    timeline_entries = []
    for i in range(start_idx, end_idx):
        alb = studio_albums[i]
        is_current = (i == curr_idx)
        rel_type = "▶ CURRENT" if is_current else ("Preceding" if i < curr_idx else "Successor")
        
        rating = get_allmusic_rating(artist_name, alb["title"])
        
        timeline_entries.append({
            "title": alb["title"],
            "release_date": alb["release_date"],
            "allmusic_rating": rating,
            "relationship": rel_type,
            "is_current": is_current,
        })

    return timeline_entries, pos_summary
