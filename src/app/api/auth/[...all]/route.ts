import { getAuth } from "@/lib/auth";

const forward = async (req: Request) => (await getAuth()).handler(req);

export { forward as GET, forward as POST };
