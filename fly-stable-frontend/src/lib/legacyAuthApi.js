const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

let accessToken = null;

export function setAccessToken(token) {
  accessToken = token || null;
}

export function getAccessToken() {
  return accessToken;
}

async function apiRequest(path, options = {}) {
  const headers = {
    "X-Requested-With": "fly-stable",
    ...(options.body instanceof FormData
      ? {}
      : options.body
        ? { "Content-Type": "application/json" }
        : {}),
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = Array.isArray(data.detail)
      ? data.detail.map((item) => item.msg).join(", ")
      : data.detail || data.message || `Request failed (${response.status})`;

    throw new Error(message);
  }

  return data;
}

export async function signup(data) {
  return apiRequest("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function login(identifier, password) {
  const body = new URLSearchParams({
    username: identifier,
    password,
  });

  const data = await apiRequest("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  setAccessToken(data.access_token);
  return data;
}

export async function requestOtp(channel, destination, purpose = "registration") {
  return apiRequest(`/api/otp/${channel}/request`, {
    method: "POST",
    body: JSON.stringify({ destination, purpose }),
  });
}

export async function verifyOtp(channel, destination, code, purpose = "registration") {
  const data = await apiRequest(`/api/otp/${channel}/verify`, {
    method: "POST",
    body: JSON.stringify({ destination, code, purpose }),
  });

  if (data.access_token) {
    setAccessToken(data.access_token);
  }

  return data;
}

export async function refreshSession() {
  const data = await apiRequest("/api/auth/refresh", {
    method: "POST",
    body: JSON.stringify({}),
  });

  setAccessToken(data.access_token);
  return data;
}

export async function getCurrentUser() {
  return apiRequest("/api/auth/me");
}

export async function restoreSession() {
  try {
    await refreshSession();
    return await getCurrentUser();
  } catch {
    setAccessToken(null);
    return null;
  }
}

export async function logout() {
  try {
    await apiRequest("/api/auth/logout", {
      method: "POST",
      body: JSON.stringify({}),
    });
  } finally {
    setAccessToken(null);
  }
}

export async function oauthSignIn(provider, idToken, nonce = null, name = null) {
  const data = await apiRequest(`/api/auth/oauth/${provider}`, {
    method: "POST",
    body: JSON.stringify({
      id_token: idToken,
      ...(nonce ? { nonce } : {}),
      ...(name ? { name } : {}),
    }),
  });

  if (data.status === "signed_in" && data.access_token) {
    setAccessToken(data.access_token);
  }

  return data;
}

export async function completeOAuthSignup(signupToken, name, phone) {
  return apiRequest("/api/auth/oauth/complete", {
    method: "POST",
    body: JSON.stringify({
      signup_token: signupToken,
      name,
      phone,
    }),
  });
}





// const API_URL = (
//   process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
// ).replace(/\/$/, "");

// let accessToken = null;

// function saveRefreshToken(token) {
//   if (typeof window !== "undefined" && token) {
//     sessionStorage.setItem("fly_stable_refresh_token", token);
//   }
// }

// function getRefreshToken() {
//   if (typeof window === "undefined") return null;

//   return sessionStorage.getItem("fly_stable_refresh_token");
// }

// function clearTokens() {
//   accessToken = null;

//   if (typeof window !== "undefined") {
//     sessionStorage.removeItem("fly_stable_refresh_token");
//   }
// }

// export function setAccessToken(token) {
//   accessToken = token || null;
// }

// export function getAccessToken() {
//   return accessToken;
// }

// async function apiRequest(path, options = {}) {
//   const headers = {
//     "X-Requested-With": "fly-stable",
//     ...(options.body && !(options.body instanceof FormData)
//       ? { "Content-Type": "application/json" }
//       : {}),
//     ...(accessToken
//       ? { Authorization: `Bearer ${accessToken}` }
//       : {}),
//     ...options.headers,
//   };

//   const response = await fetch(`${API_URL}${path}`, {
//     ...options,
//     headers,
//     credentials: "include",
//   });

//   const data = await response.json().catch(() => ({}));

//   if (!response.ok) {
//     const message = Array.isArray(data.detail)
//       ? data.detail.map((item) => item.msg).join(", ")
//       : data.detail || data.message || `Request failed (${response.status})`;

//     throw new Error(message);
//   }

//   return data;
// }

// function saveTokens(data) {
//   if (data.access_token) {
//     setAccessToken(data.access_token);
//   }

//   if (data.refresh_token) {
//     saveRefreshToken(data.refresh_token);
//   }
// }

// export async function signup(data) {
//   return apiRequest("/api/auth/signup", {
//     method: "POST",
//     body: JSON.stringify(data),
//   });
// }

// export async function login(identifier, password) {
//   const body = new URLSearchParams({
//     username: identifier,
//     password,
//   });

//   const data = await apiRequest("/api/auth/login", {
//     method: "POST",
//     headers: {
//       "Content-Type": "application/x-www-form-urlencoded",
//     },
//     body: body.toString(),
//   });

//   saveTokens(data);
//   return data;
// }

// export async function requestOtp(
//   channel,
//   destination,
//   purpose = "registration"
// ) {
//   return apiRequest(`/api/otp/${channel}/request`, {
//     method: "POST",
//     body: JSON.stringify({ destination, purpose }),
//   });
// }

// export async function verifyOtp(
//   channel,
//   destination,
//   code,
//   purpose = "registration"
// ) {
//   const data = await apiRequest(`/api/otp/${channel}/verify`, {
//     method: "POST",
//     body: JSON.stringify({ destination, code, purpose }),
//   });

//   saveTokens(data);
//   return data;
// }

// export async function refreshSession() {
//   const refreshToken = getRefreshToken();

//   if (!refreshToken) {
//     throw new Error("No refresh token found. Please log in again.");
//   }

//   const data = await apiRequest("/api/auth/refresh", {
//     method: "POST",
//     body: JSON.stringify({
//       refresh_token: refreshToken,
//     }),
//   });

//   saveTokens(data);
//   return data;
// }

// export async function getCurrentUser() {
//   return apiRequest("/api/auth/me");
// }

// export async function restoreSession() {
//   try {
//     await refreshSession();
//     return await getCurrentUser();
//   } catch (error) {
//     clearTokens();
//     return null;
//   }
// }

// export async function logout() {
//   const refreshToken = getRefreshToken();

//   try {
//     if (refreshToken) {
//       await apiRequest("/api/auth/logout", {
//         method: "POST",
//         body: JSON.stringify({
//           refresh_token: refreshToken,
//         }),
//       });
//     }
//   } finally {
//     clearTokens();
//   }
// }

// export async function oauthSignIn(
//   provider,
//   idToken,
//   nonce = null,
//   name = null
// ) {
//   const data = await apiRequest(`/api/auth/oauth/${provider}`, {
//     method: "POST",
//     body: JSON.stringify({
//       id_token: idToken,
//       ...(nonce ? { nonce } : {}),
//       ...(name ? { name } : {}),
//     }),
//   });

//   saveTokens(data);
//   return data;
// }

// export async function completeOAuthSignup(
//   signupToken,
//   name,
//   phone
// ) {
//   const data = await apiRequest("/api/auth/oauth/complete", {
//     method: "POST",
//     body: JSON.stringify({
//       signup_token: signupToken,
//       name,
//       phone,
//     }),
//   });

//   saveTokens(data);
//   return data;
// }




