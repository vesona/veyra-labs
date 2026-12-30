# serverb: serves the practice package repository on port 8800.
# GET /forget/<user> removes the keys and files an earlier attempt left for that practice user.
import functools, glob, http.server, os, re, shutil

PRACTICE_USERS = ("ops", "deploy", "backup")


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/newhome/"):
            return self.new_home(self.path[len("/newhome/"):])
        if not self.path.startswith("/forget/"):
            return super().do_GET()
        user = self.path[len("/forget/"):]
        if user not in PRACTICE_USERS:
            return self.send_error(404)
        shutil.rmtree(f"/home/{user}/.ssh", ignore_errors=True)
        for report in glob.glob(f"/home/{user}/report-*.txt"):
            os.remove(report)
        self.send_response(200)
        self.end_headers()

    def new_home(self, name):
        """Adds one more folder under /exports/homes, to test wildcard maps."""
        if not re.fullmatch(r"guest[0-9]{4}", name):
            return self.send_error(404)
        os.makedirs(f"/exports/homes/{name}", mode=0o755, exist_ok=True)
        with open(f"/exports/homes/{name}/welcome.txt", "w") as welcome:
            welcome.write(f"welcome {name}\n")
        os.chmod(f"/exports/homes/{name}/welcome.txt", 0o644)
        self.send_response(200)
        self.end_headers()


handler = functools.partial(Handler, directory="/srv/practice")
http.server.ThreadingHTTPServer(("0.0.0.0", 8800), handler).serve_forever()
