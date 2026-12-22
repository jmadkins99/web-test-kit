#!/usr/bin/env bash
# The kit's deploy-time cache-busting stamp, run by an app's Pages build job
# on the checked-out site just before it packs the site for upload. Rewrites
# every local <script src> and <link rel=stylesheet> in index.html to carry
# ?v=<commit SHA>, replacing any ?v= already there and keeping other query
# parameters and the fragment. External URLs (https:, data:, //host) are left
# alone. A browser that loads a newly deployed index.html then always fetches
# that deploy's scripts and stylesheets, never a copy cached from an earlier
# deploy (GitHub Pages serves every file with Cache-Control: max-age=600).
# Then reads index.html again, more loosely (unquoted attributes too), and
# fails, naming each asset, when a local script or stylesheet is left without
# the stamp, so a half-stamped deploy never goes out. Also fails when there is
# no index.html, no SHA or no local script or stylesheet at all.
# The SHA is $GITHUB_SHA, or `git rev-parse HEAD` in the site root.
# Usage, from the app's tests folder: bash node_modules/web-test-kit/stamp.sh [site root]
# The site root defaults to the tests folder's parent.
# Self-test: check-stamp.sh.
set -u
cd "${1:-..}" || exit 1

die() { echo "FAIL  stamp: $1"; exit 1; }

[ -f index.html ] || die "no index.html in $PWD"
SHA=${GITHUB_SHA:-$(git rev-parse HEAD 2> /dev/null)}
[[ $SHA =~ ^[0-9a-f]{7,64}$ ]] || die "no commit SHA (GITHUB_SHA is unset and git rev-parse HEAD failed)"

# The rewrite: src="..." or src='...' on a script, href on a stylesheet link.
STAMP_SHA=$SHA perl -0777 -pi -e '
    my $sha = $ENV{STAMP_SHA};
    sub stamp {
        my ($url) = @_;
        return $url if $url eq "" || $url =~ m{^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|//)};
        my ($path, $query, $frag) = $url =~ /^([^?#]*)(?:\?([^#]*))?(#.*)?$/s;
        my @params = grep { length && !/^v=/ } split /&/, ($query // "");
        return $path . "?" . join("&", @params, "v=$sha") . ($frag // "");
    }
    s{<(script|link)(\s[^>]*)>}{
        my ($tag, $attrs) = ($1, $2);
        my $attr = $tag eq "script" ? "src" : "href";
        if ($tag eq "script" || $attrs =~ /\srel=["\x27]?(?:[^"\x27>]*\s)?stylesheet/i) {
            $attrs =~ s{(\s$attr=)(["\x27])(.*?)\2}{$1 . $2 . stamp($3) . $2}es;
        }
        "<$tag$attrs>";
    }ges;
' index.html || die "could not rewrite index.html"

# The check: every local script and stylesheet, however its attribute is
# written, carries v=<SHA>. Prints "<ok|bad><TAB><url>" for each.
LIST=$(STAMP_SHA=$SHA perl -0777 -ne '
    my $sha = $ENV{STAMP_SHA};
    while (/<(script|link)(\s[^>]*)>/gis) {
        my ($tag, $attrs) = (lc $1, $2);
        next if $tag eq "link" && $attrs !~ /\srel\s*=\s*["\x27]?(?:[^"\x27>]*\s)?stylesheet/i;
        my $attr = $tag eq "script" ? "src" : "href";
        next unless $attrs =~ /\s$attr\s*=\s*(?:"([^"]*)"|\x27([^\x27]*)\x27|([^\s>]+))/i;
        my $url = $1 // $2 // $3;
        next if $url =~ m{^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|//)};
        my $ok = $url =~ /\?(?:[^#]*&)?v=\Q$sha\E(?:&|#|$)/;
        print(($ok ? "ok" : "bad"), "\t$url\n");
    }
' index.html) || die "could not read index.html back"

[ -n "$LIST" ] || die "found no local <script src> or <link rel=stylesheet> in index.html"
FAILED=0
while IFS=$'\t' read -r state url; do
    [ "$state" = ok ] || { echo "FAIL  stamp: index.html: $url is not stamped with ?v=$SHA"; FAILED=1; }
done <<< "$LIST"
[ $FAILED -eq 0 ] && echo "stamp: $(grep -c . <<< "$LIST") local scripts and stylesheets in index.html carry ?v=$SHA"
exit $FAILED
