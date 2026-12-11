import React, { useEffect, useState } from "react";
import lionxStorage from "../lib";

const CookieStorage = () => {
  const [user, setUser] = useState({});

  useEffect(() => {
    const storeData = new lionxStorage("cookies");
    const expireData = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    storeData.set("user", { name: "john" }, { expires: expireData, path: "/" });
    setUser(storeData.get("user") || {});
    return () => storeData.destroy();
  }, []);

  return (
    <div>
      <h2>cookie Data:</h2>
      <pre>
        {JSON.stringify(user)}
      </pre>
    </div>
  )
}

export default CookieStorage