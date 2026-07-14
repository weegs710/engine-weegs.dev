#!/usr/bin/env nu

# pivots frontmatter key: value pairs into a record via parse+flatten+transpose
def parse-frontmatter [content: string] {
  let lines = ($content | lines)
  if ($lines | is-empty) or (($lines | first) != "---") { return {} }
  let rest = ($lines | skip 1)
  let closes = ($rest | enumerate | where item == "---")
  if ($closes | is-empty) { return {} }
  let close_idx = ($closes | first | get index)
  let kv = ($rest | take $close_idx
    | each { parse '{key}: {val}' }
    | flatten)
  if ($kv | is-empty) { return {} }
  $kv | update val { str trim --char '"' } | transpose -r -d
}

def main [dir: string] {
  let base = ($dir | str trim --right --char '/')
  glob $"($base)/*.md"
    | where { |p| ($p | path basename) !~ '(?i)readme' }
    | each { |path|
        let fm = parse-frontmatter (open --raw $path)
        let slug = ($path | path basename)
        {
          slug: $slug,
          title: ($fm.title? | default ($slug | str replace '.md' '' | str replace --all '-' ' ')),
          date: ($fm.date? | default ''),
        }
      }
    | sort-by date -r
    | to json
    | save -f $"($base)/index.json"
  print $"wrote index to ($base)/index.json"
}
