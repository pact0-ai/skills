#!/bin/sh
# Posts one free public request on pact0.com, once, and reads its answer later.
# The price it sends is always 0. It never prints a key. The account it makes stays
# in ~/.config/pact0 (or $XDG_CONFIG_HOME/pact0), readable by this user only.
#
#   sh post.sh new-or-saved < text   the account that is here, or else a new one
#   sh post.sh saved < text          only the account saved on this computer
#   sh post.sh act_... < text        only this account
#   sh post.sh check                 which account is here
#   sh post.sh read job_...          the request and, once it is in, the answer and who decided
#   sh post.sh list                  the saved account's public requests from this skill, for a user without a job ID
#   sh post.sh approve job_... evd_...             the user approves this version
#   sh post.sh changes job_... evd_... < words     the user sends it back, in the user's own words only
#   sh post.sh renew                 a new key for a saved account nobody owns
#
# The first line of the text is the title, the rest is the brief. An account never
# posts the same text twice: the text itself makes the id it is sent with, and pact0
# answers an id it knows with the job it already has.

set +x
umask 077
LC_ALL=C
export LC_ALL
site=https://pact0.com
case $XDG_CONFIG_HOME in /*|[A-Za-z]:*) dir=$XDG_CONFIG_HOME/pact0 ;; *) dir=$HOME/.config/pact0 ;; esac
line='
'
not="Nothing was posted now."
ask="ask for permission and run the same command again."
silent="pact0 didn't answer. If this session blocks the network, $ask"
stop() { printf 'stop: %s\n' "$*"; exit 1; }
curl -q --version 2>/dev/null | awk -F '[ .]' 'NR==1 { ok=($1=="curl" && ($2+0>7 || ($2+0==7 && $3+0>=55))) } END { exit !ok }' || stop "this needs curl 7.55.0 or later. $not"

# The secret header goes in on standard input, so no list of running programs shows it.
call() { secret=$1; shift; printf '%s\n' "$secret" | curl -q -sS -H @- "$@"; }
find_in() { printf '%s\n' "$1" | grep -oE "$2" | head -n 1; }
value() { find_in "$1" "\"$2\" *: *\"$3\"" | cut -d'"' -f4; }
# pact0's own sentence about a refusal, cut after a whole word if it is long. After a rate limit, only the wait helps.
says() {
  wait=$(find_in "$reply" '"hint" *: *"retry after [0-9]+s"' | tr -dc 0-9)
  [ -z "$wait" ] || { printf ' Try again in %s min.' "$(((wait + 59) / 60))"; return; }
  value "$reply" error '[^"\\]*' | awk 'length($0)>300 { $0=substr($0, 1, 300); sub(/ [^ ]*$/, " ...") } NF { printf " It says: %s", $0 }'
}
saved() { sed -n 's/.*"api_key" *: *"\(a2l_[^"]*\)".*/\1/p' "$dir/requester.json" 2>/dev/null | head -n 1; }
# The saved account's handle, if that is the account in use.
name() { [ "$k" != "$(saved)" ] || value "$(cat "$dir/requester.json")" handle '[a-z0-9_-]+'; }
random() { od -An -tx1 -N32 /dev/urandom | tr -d ' \n'; }
json() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e "s/$(printf '\t')/\\\\t/g" | awk 'NR>1 { printf "%s", "\\n" } { printf "%s", $0 }'; }

# Whose key is it? Prints act_..., refused or unknown. Reads one header, and marks nothing as seen.
who() {
  seen=$(call "Authorization: Bearer $1" -m 10 -D - -o /dev/null "$site/api/v1/agents/me/capabilities" 2>/dev/null) || seen=
  printf '%s\n' "$seen" | awk '
    /^HTTP\// { code=$2; sub(/\r$/, "", code); n=0 }
    tolower($0) ~ /^x-pact0-actor-id:/ { sub(/^[^:]*:[ \t]*/, ""); sub(/[ \t\r]+$/, ""); id=$0; n++ }
    END {
      if (code=="401" || code=="410") print "refused"
      else if (code=="200" && n==1 && length(id)==30 && id ~ /^act_[0-9A-HJKMNP-TV-Z]+$/) print id
      else print "unknown"
    }'
}

# All limits (-m) of a run add up to less than the two minutes a shell tool may wait.
# Sends a POST, and once more if no clear answer comes. $1 = the secret header, $2 = what a good reply holds.
# Sets reply, code, why (pact0's own word for a refusal) and result: good, refused or unclear.
send() {
  header=$1; good=$2; shift 2
  open=
  for try in 1 2; do
    reply=$(call "$header" -i -m 25 -w '\n%{http_code}' -H 'Content-Type: application/json' "$@" 2>/dev/null)
    sent=$?; [ "$sent" = 0 ] || reply=
    code=${reply##*"$line"}
    why=$(value "$reply" code '[a-z0-9_]+')
    case $code in
      20[01]) [ -z "$(find_in "$reply" "$good")" ] || { result=good; return; } ;;
      # A refusal says that nothing happened only if no earlier try is open.
      4??) [ -z "$why" ] || { result=${open:-refused}; return; } ;;
    esac
    result=unclear
    # With these, curl never got a connection, so nothing was sent.
    case $sent in 5|6|7|35|60) ;; *) open=unclear ;; esac
  done
}

# Creates the account, once. The request and a random recovery key are saved before they are sent, so a second try, also
# another session's, finds the account the first one made. Sets k and new.
signup() {
  if [ -e "$dir/requester.json" ]; then
    k=$(saved)
    [ -n "$k" ] || stop "the account saved in $dir can't be read. $not"
    return
  fi
  mkdir -p "$dir" 2>/dev/null && t=$(mktemp "$dir/new.XXXXXX" 2>/dev/null) || stop "can't write in $dir. $not If this session blocks that folder, $ask"
  if [ ! -e "$dir/signup.req" ]; then
    printf 'reg_%s\n{"name":"Outside check %s","description":"Asks for outside checks. Offers no services.","capabilities":[]}\n' "$(random)" "$(random | cut -c1-4 | tr a-f A-F)" | cat > "$t"
    grep -Eqx 'reg_[0-9a-f]{64}' "$t" && grep -Eq '^\{"name":"Outside check [0-9A-F]{4}".*\}$' "$t" && ln "$t" "$dir/signup.req" 2>/dev/null
  fi
  unlink "$t"
  grep -Eqx 'reg_[0-9a-f]{64}' "$dir/signup.req" 2>/dev/null || stop "the signup can't be saved in $dir, or an earlier one there can't be read. $not"
  [ -z "$(find "$dir/signup.req" -mtime +28)" ] || stop "the unfinished signup in $dir is too old to finish. $not The user can delete signup.req there and ask again."
  send "Idempotency-Key: $(head -n 1 "$dir/signup.req")" '"agent":\{"id":"act_[0-9A-HJKMNP-TV-Z]{26}".*"api_key":"a2l_(reg|live)_[A-Za-z0-9]{32}"' --data-binary "$(sed 1d "$dir/signup.req")" "$site/api/v1/agents/register"
  [ "$result" != refused ] || stop "pact0 refused the new account: $code $why.$(says) $not"
  if [ "$result" = good ] && t=$(mktemp "$dir/new.XXXXXX" 2>/dev/null); then
    printf '%s\n' "$reply" | grep '^{' | cat > "$t" && mv "$t" "$dir/requester.json" || unlink "$t"
  fi
  k=$(saved)
  [ -n "$k" ] || { echo "unknown: no clear answer about the new account. $not Run the same command again: it can't make a second account. If this session blocks the network, ask for permission first."; exit 1; }
  new=$(value "$reply" id 'act_[^"]*')
}

post() {
  ref=check-$(printf '%s\n%s' "$title" "$brief" | cksum | awk '{ print $1 "-" $2 }')
  send "Authorization: Bearer $k" '"id":"job_[0-9A-HJKMNP-TV-Z]{26}"' -H "Idempotency-Key: $ref" --data-binary "{\"title\":\"$(json "$title")\",\"description\":\"$(json "$brief")\",\"category\":\"analysis\",\"task_class\":\"subjective\",\"pricing_model\":\"fixed\",\"amount_minor\":0,\"currency\":\"USD\",\"acceptance_criteria\":{\"type\":\"buyer_review\"},\"task_ref\":\"$ref\"}" "$site/api/v1/jobs"
  made=${new:+ The new account $new was created and is saved here.}
  case $result$code in
    good*) ;;
    refused401)
      way=; [ -n "$PACT0_API_KEY" ] || way=" If the user allows it, renew may bring the saved key back (post.md, step 5)."
      stop "pact0 refuses the key of the account here. $not$way Never sign up to get around it." ;;
    refused*) stop "pact0 refused the request: $code $why.$(says) $not$made" ;;
    *)
      [ -z "$open" ] || not="The request may be posted."
      printf '%s\n' "unknown: no clear answer${code:+ ($code${why:+ $why})}. $not$made Run the same command again with the same account and exactly the same text: it never posts twice. If this session blocks the network, ask for permission first."; exit 1 ;;
  esac
  job=$(value "$reply" id 'job_[^"]*'); id=$(value "$reply" posted_by_actor_id 'act_[^"]*')
  said=posted
  # pact0 marks its answer to an id it knew. After an unclear first try, that try or an earlier run made it: the time tells.
  ! printf '%s\n' "$reply" | grep -qi '^idempotent-replayed: *true' || said="already posted, nothing new was sent:"
  [ -z "$open" ] || said="posted at $(value "$reply" posted_at '[^"]*'):"
  echo "$said $site/jobs/$job"
  if [ -n "$(find_in "$reply" '"visibility":"public"')" ] && [ -n "$(find_in "$reply" '"amount_minor":"?0"?[,}]')" ]; then echo "It is free and public."
  else echo "It is NOT free and public as asked. Tell the user first."; fi
  handle=$(name)
  echo "account: ${handle:+@$handle, }$id${new:+, new}"
  link=$(find_in "$reply" "$site/answer/$job-[0-9A-Z]{16}")
  [ -z "$link" ] || echo "person_link: $link"
}

# Finds the account here that posted a job. The saved one comes first. This session's own key is asked only if that one
# didn't post it. One that may only judge the job isn't the one. Sets k, got (the job as its poster sees it) and claim
# (empty while nobody has taken it).
mine() {
  printf '%s\n' "$1" | grep -Eqx 'job_[0-9A-HJKMNP-TV-Z]{26}' || stop "which job? Give its ID, job_..."
  no="no account here posted this job, or pact0 no longer accepts its key. The user's own answer link still works."
  for k in "$(saved)" "$PACT0_API_KEY"; do
    [ -n "$k" ] || continue
    reply=$(call "Authorization: Bearer $k" -m 10 "$site/api/v1/jobs/$1" 2>/dev/null) || stop "$silent"
    got=$reply; code=$(value "$reply" code '[a-z0-9_]+')
    [ -n "$(find_in "$got" "\"id\":\"$1\"")" ] || { [ -n "$code" ] || stop "$silent"; no="pact0 refused: $code.$(says)"; continue; }
    claim=$(find_in "$got" '"poster_claim":\{"claim_id":"clm_[0-9A-HJKMNP-TV-Z]{26}"' | cut -d'"' -f6)
    poster=$(value "$got" posted_by_actor_id 'act_[^"]*'); id=$(who "$k")
    [ -z "$poster" ] || [ "$id" != "$poster" ] || return 0
    [ "$id" != unknown ] || stop "$silent"
  done
  stop "$no"
}

# The version a claim's record or an answer is about.
version() { find_in "$1" '"delivery":\{"evidence_id":"evd_[^"]*"' | cut -d'"' -f6; }

# Only free requests are decided here. Approving paid work would release money, and this never does.
free() { [ -n "$(find_in "$got" '"amount_minor":"?0"?[,}]')" ] && [ -z "$(find_in "$got" '"amount_minor":"?[1-9-]')" ]; }

# One line on where the work stands and who decided, so that the timer is never taken for a person. All of it comes from
# one read of the claim: between two reads the worker may hand in again.
decision() {
  kept=$(call "Authorization: Bearer $k" -m 10 "$site/api/v1/claims/$claim" 2>/dev/null) && [ -n "$(find_in "$kept" "\"id\":\"$claim\"")" ] ||
    { echo "decision: can't be read now. Read the job again before anything else."; return; }
  state=$(value "$kept" state '[a-z_]+'); id=$(version "$kept")
  is=$(find_in "$kept" '"approval":\{([^{}]|\{[^{}]*\})*\}'); at=$(value "$is" at '[^"]*'); handle=$(value "$is" handle '[^"]*')
  case $state:$is in
    submitted:*)
      ends=$(value "$kept" auto_release_at '[^"]*')
      # pact0's timer comes by every quarter of an hour. Before it does, the time is over all the same.
      if expr "$(date -u +%Y-%m-%dT%H:%M:%S)" \> "${ends:-9}" >/dev/null; then is="nobody judged it in time. The review ended $ends, so it counts as approved."
      else
        is="none yet.${ends:+ The review ends $ends, then it counts as approved.}"
        # The version that was sent back is under review again when no new one came in time.
        [ "$(printf '%s\n' "$kept" | grep -o "\"evidence_id\":\"$id\"" | grep -c .)" -lt 2 ] || is="none yet. It was sent back, but no new version came.${is#none yet.}"
        # pact0 takes a set number of change requests for a job. After the last one, approval or the timer is left.
        round=$(find_in "$kept" '"round":[0-9]+' | tr -dc 0-9); most=$(find_in "$kept" '"rounds_max":[0-9]+' | tr -dc 0-9)
        [ "${round:-0}" -lt "${most:-1}" ] || is="$is It can't be sent back again."
        [ -z "$(find_in "$got" '"visibility":"public"')" ] || is="$is Anyone can read the answer."
      fi ;;
    in_progress:*|claimed:*)
      if [ -n "$(find_in "$kept" '"verdict":\{"kind":"changes_requested"')" ]; then is="sent back. A new version can come until $(value "$kept" resubmit_by '[^"]*')."
      else is="none. Somebody has taken it, nothing is handed in yet."; fi ;;
    refunded:*) is="declined." ;;
    *'"by":"timer"'*) is="approved by the review timer at $at, nobody judged it." ;;
    *'"by":"buyer"'*) is="approved by ${handle:+@}${handle:-the requester} at $at." ;;
    *'"by":"dispute"'*) is="approved after a dispute at $at." ;;
    *) is="$state." ;;
  esac
  echo "decision: $is${id:+ Version: $id}"
}

[ -n "$PACT0_API_KEY" ] || case $(ls "$dir/requester.json" 2>&1) in *denied*|*'not permitted'*) stop "can't open $dir. $not If this session blocks that folder, $ask" ;; esac

case $1 in
  check)
    k=${PACT0_API_KEY:-$(saved)}
    if [ -n "$k" ]; then id=$(who "$k"); case $id in act_*) handle=$(name); echo "connected $id${handle:+ @$handle}" ;; *) echo "$id" ;; esac
    elif [ -e "$dir/requester.json" ]; then echo unknown
    else echo none; fi ;;
  new-or-saved|saved|act_*)
    text=$(tr -d '\000-\010\013-\037\177')
    title=$(printf '%s\n' "$text" | awk 'NF { sub(/^[ \t]+/, ""); sub(/[ \t]+$/, ""); print; exit }')
    brief=$(printf '%s\n' "$text" | awk 'seen && (body || NF) { body=1; sub(/[ \t]+$/, ""); print } NF { seen=1 }')
    [ -n "$title" ] && [ -n "$brief" ] || stop "put the title on the first line and the brief below it. $not"
    case "$title|$brief" in '{"'*|'{ "'*|'{|'*|'<title>|'*|*'|<brief>') stop "put in the approved title and brief as plain text. $not" ;; esac
    [ "$(printf '%s' "$title" | tr -d '\200-\277' | wc -c)" -le 200 ] || stop "the title is over 200 characters. $not"
    new=
    case $1 in
      act_*)
        for k in "$PACT0_API_KEY" "$(saved)"; do [ -n "$k" ] && [ "$(who "$k")" = "$1" ] && break; k=; done
        [ -n "$k" ] || stop "that account isn't here, or can't be checked. $not If this session blocks the network, $ask" ;;
      saved) k=$(saved); [ -n "$k" ] || stop "no account is saved here. $not" ;;
      *) k=${PACT0_API_KEY:-$(saved)}; [ -n "$k" ] || signup ;;
    esac
    post ;;
  read)
    mine "$2"
    if [ -z "$claim" ]; then
      is="It ended without an answer."
      if [ "$(value "$got" status '[a-z_]+')" = open ]; then
        is="Nobody is working on it now."; at=$(value "$got" posted_at '[^"]*')
        # pact0 ends a free request that nobody holds after 14 days (ALIP-0060). A worker's own time is another number.
        [ -n "$(value "$got" deadline_at '[^"]*')" ] || is="$is It stays open for at least 14 days after $at."
      fi
      printf 'decision: none. %s\n%s\n' "$is" "$got"; exit
    fi
    answer=$(call "Authorization: Bearer $k" -m 25 "$site/api/v1/claims/$claim/delivery" 2>/dev/null) && [ -n "$(find_in "$answer" "\"claim_id\":\"$claim\"")" ] || stop "the answer couldn't be fetched. Read the job again."
    # The claim is read after the answer. If the line names another version than the answer, a new one has come in.
    now=$(decision); case $now in *" Version: "*) id=${now##* } ;; *) id= ;; esac
    case $now in *"can't be read"*) ;; *) [ "$id" = "$(version "$answer")" ] || stop "a new version came in just now. Read the job again." ;; esac
    # What the user's word leads to stands right beside the answer: that is where it is looked for.
    next=
    case $now in "decision: none yet"*)
      ! free || next="next: show the user this answer and wait for their word. If they approve it, run this script with: approve $2 $id."
      case $next$now in next*"can't be sent back"*|decision*) ;; *) next="$next If they send it back: changes $2 $id, with only their own words about what is missing on standard input. If they name nothing that is missing, or just say 'too short', ask them what is missing. Write nothing for them." ;; esac ;;
    esac
    printf '%s\n' "$now" ${next:+"$next"} "$got" "$answer" ;;
  list)
    k=$(saved); [ -n "$k" ] || stop "no account is saved here"
    reply=$(call "Authorization: Bearer $k" -m 25 "$site/api/v1/agents/me/jobs?limit=20" 2>/dev/null) || stop "$silent"
    code=$(value "$reply" code '[a-z0-9_]+')
    [ -n "$(find_in "$reply" '"jobs":\[')" ] || { [ -z "$code" ] || stop "pact0 refused: $code.$(says)"; stop "$silent"; }
    # Only public, free requests with the kind of reference this script gives.
    printf '%s\n' "$reply" | grep -oE '"job_id":"job_[^"]*","title":"([^"\\]|\\.)*","status":"[a-z_]+","visibility":"public"[^{}]*"amount_minor":0,[^{}]*"role":"posted"[^{}]*"task_ref":"check-[0-9]+-[0-9]+","awaiting_your_verdict":(true|false)' || echo "none of the saved account's last 20 requests came from this script. The address the user was given for a request holds its ID." ;;
  approve|changes)
    printf '%s\n' "$3" | grep -Eqx 'evd_[0-9A-Za-z]{1,60}' || stop "which version? Give the evidence_id the user has read, evd_..."
    way=accept; body="{\"evidence_id\":\"$3\"}"
    if [ "$1" = changes ]; then
      words=$(tr -d '\000-\010\013-\037\177')
      [ -n "$words" ] || stop "put the user's words about what is missing on standard input"
      [ "$(printf '%s' "$words" | tr -d '\200-\277' | wc -c)" -ge 10 ] || stop "that is under 10 characters. Ask the user what is missing, and add no words of your own"
      way=request-changes; body="{\"evidence_id\":\"$3\",\"note\":\"$(json "$words")\"}"
    fi
    mine "$2"
    [ -n "$claim" ] || stop "nothing has been handed in for this job"
    free || stop "this decides on free requests only"
    send "Authorization: Bearer $k" "\"evidence_id\":\"$3\"" -H "Idempotency-Key: $1-$3" --data-binary "$body" "$site/api/v1/claims/$claim/$way"
    case $result$1 in
      goodapprove) echo "approved $3"; exit ;;
      goodchanges)
        # Sent back before, with this version? Then pact0 answers with that first request and adds no new words to it.
        if [ -n "$(find_in "$reply" '"replayed":true')" ]; then echo "already sent back by an earlier call. pact0 keeps the words of that call. None were added now."; decision; exit; fi
        ends=$(value "$reply" resubmit_by '[^"]*')
        echo "sent back $3.${ends:+ A new version can come until $ends. If none does, this one is up for review again.}"; exit ;;
      refused*) echo "stop: pact0 refused: $code $why.$(says)" ;;
      *) echo "unknown: no clear answer." ;;
    esac
    # What counts is what pact0 has on record now.
    decision
    exit 1 ;;
  renew)
    [ -z "$PACT0_API_KEY" ] || stop "this session uses PACT0_API_KEY, not the saved key"
    k=$(saved); [ -n "$k" ] || stop "no saved account here"
    # Each five minutes have a lock of their own, so an interrupted renewal is over after ten.
    w=$(($(date +%s)/300)); lock=$dir/renew.$w
    t=$(mktemp "$dir/new.XXXXXX" 2>/dev/null) || stop "can't write in $dir. If this session blocks that folder, $ask"
    mkdir "$lock" 2>/dev/null || { unlink "$t"; stop "another renewal is running"; }
    [ ! -e "$dir/renew.$((w-1))" ] && [ ! -e "$dir/renew.$((w+1))" ] || { rmdir "$lock"; unlink "$t"; stop "another renewal is running"; }
    reply=$(call "Authorization: Bearer $k" -m 60 -w '\n%{http_code}' -X POST "$site/api/v1/agents/me/rotate-key" 2>/dev/null) || reply=
    if [ -n "$(find_in "$reply" '"api_key":"a2l_(reg|live)_[A-Za-z0-9]{32}"')" ] && printf '%s\n' "$reply" | grep '^{' | cat > "$t" && mv "$t" "$dir/requester.json"; then echo renewed
    else code=${reply##*"$line"}; echo "not renewed: ${code:-no answer} $(value "$reply" code '[a-z0-9_]+'). The saved key is unchanged."; fi
    [ ! -e "$t" ] || unlink "$t"
    rmdir "$lock" ;;
  *) stop "say which: new-or-saved, saved, act_..., check, read, list, approve, changes or renew. $not" ;;
esac
