#!/usr/bin/env nu
# guestbook moderation -- list and delete entries via wrangler KV

# namespace id comes from the environment so it stays out of the public repo
def ns-id [] {
    let id = ($env | get -o GUESTBOOK_NS_ID)
    if ($id | is-empty) {
        error make {msg: "set $env.GUESTBOOK_NS_ID to the guestbook KV namespace id"}
    }
    $id
}

def get-entries [] {
    let raw = (try {
        cd /tmp; ^nix run nixpkgs#wrangler -- kv key get --namespace-id (ns-id) --remote entries
    } catch {
        return []
    })
    if ($raw | is-empty) { return [] }
    # strip wrangler/nix banner lines before the JSON array
    let idx = ($raw | str index-of '[')
    if $idx == -1 { return [] }
    $raw | str substring $idx.. | from json
}

def put-entries [entries: list] {
    cd /tmp; ^nix run nixpkgs#wrangler -- kv key put --namespace-id (ns-id) --remote entries ($entries | to json)
}

# show all entries
def "main list" [] {
    let entries = (get-entries)
    if ($entries | is-empty) {
        print "(no entries)"
        return
    }
    $entries | enumerate | each {|it| {
        "#":     $it.index
        id:      $it.item.id
        name:    $it.item.name
        message: ($it.item.message | str substring 0..59)
        date:    $it.item.date
    }}
}

# delete an entry by id (get the id from `main list`)
def "main delete" [id: string] {
    let entries = (get-entries)
    let filtered = ($entries | where id != $id)
    if ($filtered | length) == ($entries | length) {
        error make {msg: $"no entry with id '($id)'"}
    }
    put-entries $filtered
    print $"deleted ($id)"
}

def main [] {
    print "usage:"
    print "  nu moderate.nu list"
    print "  nu moderate.nu delete <id>"
}
