'use strict';

let gl;
let surface;
let shProgramWebCam;
let shProgram;
let spaceball;
let stereoCam;

let iTextureWebCam = null;
let phoneRotationMatrix = m4.identity();
let video;
let lastTime = null;

let rotationX = 0;
let rotationY = 0;
let rotationZ = 0;

const GYRO_DEADZONE = 0.01;

function initSensor() {
    const socket = new WebSocket("ws://localhost:8080");

    socket.onopen = () => {
        console.log("[Sensor] WebSocket connected");
    };

    socket.onerror = (e) => {
        console.error("[Sensor] WebSocket error:", e);
    };

    socket.onmessage = (event) => {
        let data;
        try {
            data = JSON.parse(event.data);
        } catch (e) {
            return;
        }

        if (!data.payload || !Array.isArray(data.payload)) return;

        const gyroEntry = data.payload.find(entry => entry.name === "gyroscope");
        if (!gyroEntry || !gyroEntry.values) return;

        const v = gyroEntry.values;
        let wx, wy, wz;
        
        if (Array.isArray(v)) {
            wx = v[0];
            wy = v[1];
            wz = v[2];
        } else {
            wx = v.x;
            wy = v.y;
            wz = v.z;
        }

        if (Math.abs(wx) < GYRO_DEADZONE) wx = 0;
        if (Math.abs(wy) < GYRO_DEADZONE) wy = 0;
        if (Math.abs(wz) < GYRO_DEADZONE) wz = 0;

        const now = performance.now();
        if (lastTime === null) {
            lastTime = now;
            return;
        }

        const dt = Math.min((now - lastTime) / 1000, 0.1); 
        lastTime = now;

        rotationX += wx * dt;
        rotationY += wy * dt;
        rotationZ += wz * dt;

        if (wx !== 0 || wy !== 0 || wz !== 0) {
            const deltaRot = m4.multiply(
                m4.axisRotation([1, 0, 0], wx * dt),
                m4.multiply(
                    m4.axisRotation([0, 1, 0], wy * dt),
                    m4.axisRotation([0, 0, 1], wz * dt)
                )
            );
            phoneRotationMatrix = m4.multiply(deltaRot, phoneRotationMatrix);
        }
    };
}

function ShaderProgram(name, program) {
    this.name = name;
    this.prog = program;

    this.iAttribVertex = -1;
    this.iAttribTexCoords = -1;
    this.iColor = -1;
    this.iModelViewProjectionMatrix = -1;
    this.iModelViewMatrix = -1;
    this.iSampler = -1;

    this.Use = function() {
        gl.useProgram(this.prog);
    }
}

function draw() {
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (video && video.readyState === video.HAVE_ENOUGH_DATA) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video);
    }

    shProgramWebCam.Use();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, iTextureWebCam);
    gl.uniform1i(shProgramWebCam.iSampler, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    shProgram.Use();

    let modelView = m4.multiply(spaceball.getViewMatrix(), phoneRotationMatrix);

    let rotateToPointZero = m4.axisRotation([0.707, 0.707, 0], 0.7);
    let translateToPointZero = m4.translation(0, -0.2, -12);

    const colorPolygon = new Float32Array([0.3, 0.6, 0.6, 0.9]);
    const colorEdge    = new Float32Array([0.8, 1.0, 1.0, 0.8]);

    let matrLeftFrustum = stereoCam.calcLeftFrustum();
    gl.uniformMatrix4fv(shProgram.iProjectionMatrix, false, matrLeftFrustum);

    let translateLeftEye = m4.translation(stereoCam.eyeSeparation / 2, 0, 0);

    let matAccum0 = m4.multiply(rotateToPointZero, modelView);
    let matAccum1 = m4.multiply(translateLeftEye, matAccum0);
    let matAccum2 = m4.multiply(translateToPointZero, matAccum1);

    gl.uniformMatrix4fv(shProgram.iModelViewMatrix, false, matAccum2);

    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1, 0);

    gl.colorMask(true, false, false, true);
    gl.uniform4fv(shProgram.iColor, colorPolygon);
    surface.Draw();
    gl.uniform4fv(shProgram.iColor, colorEdge);
    surface.DrawWireframe();

    gl.clear(gl.DEPTH_BUFFER_BIT);

    let matrRightFrustum = stereoCam.calcRightFrustum();
    gl.uniformMatrix4fv(shProgram.iProjectionMatrix, false, matrRightFrustum);

    let translateRightEye = m4.translation(-stereoCam.eyeSeparation / 2, 0, 0);

    matAccum0 = m4.multiply(rotateToPointZero, modelView);
    matAccum1 = m4.multiply(translateRightEye, matAccum0);
    matAccum2 = m4.multiply(translateToPointZero, matAccum1);

    gl.uniformMatrix4fv(shProgram.iModelViewMatrix, false, matAccum2);

    gl.colorMask(false, true, true, true);
    gl.uniform4fv(shProgram.iColor, colorPolygon);
    surface.Draw();
    gl.uniform4fv(shProgram.iColor, colorEdge);
    surface.DrawWireframe();

    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.colorMask(true, true, true, true);
}

function initGL() {
    let prog = createProgram(gl, vertexShaderSource, fragmentShaderSource);
    shProgram = new ShaderProgram('Basic', prog);
    shProgram.Use();

    shProgram.iAttribVertex     = gl.getAttribLocation(prog, "vertex");
    shProgram.iModelViewMatrix  = gl.getUniformLocation(prog, "ModelViewMatrix");
    shProgram.iProjectionMatrix = gl.getUniformLocation(prog, "ProjectionMatrix");
    shProgram.iColor            = gl.getUniformLocation(prog, "color");

    let progWebCam = createProgram(gl, vertexShaderWebCamSource, fragmentShaderWebCamSource);
    shProgramWebCam = new ShaderProgram('WebCam', progWebCam);
    shProgramWebCam.Use();

    shProgramWebCam.iSampler = gl.getUniformLocation(progWebCam, "video");

    surface = new Model('KleinBottle');
    surface.CreateKleinBottleSurface(45, 30);

    stereoCam = new StereoCamera(
        0.7,    
        14.0,   
        1.3,    
        0.4,    
        8.0,    
        90.0    
    );

    gl.enable(gl.DEPTH_TEST);
}

function createProgram(gl, vShader, fShader) {
    let vsh = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vsh, vShader);
    gl.compileShader(vsh);
    if (!gl.getShaderParameter(vsh, gl.COMPILE_STATUS)) {
        throw new Error("Error in vertex shader: " + gl.getShaderInfoLog(vsh));
    }
    let fsh = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fsh, fShader);
    gl.compileShader(fsh);
    if (!gl.getShaderParameter(fsh, gl.COMPILE_STATUS)) {
        throw new Error("Error in fragment shader: " + gl.getShaderInfoLog(fsh));
    }
    let prog = gl.createProgram();
    gl.attachShader(prog, vsh);
    gl.attachShader(prog, fsh);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error("Link error in program: " + gl.getProgramInfoLog(prog));
    }
    return prog;
}

function updateParameters() {
    const eyeSep = parseFloat(document.getElementById('eyeSeparation').value);
    const fov    = parseFloat(document.getElementById('fov').value);
    const near   = parseFloat(document.getElementById('nearClipping').value);
    const conv   = parseFloat(document.getElementById('convergence').value);

    stereoCam.eyeSeparation       = eyeSep;
    stereoCam.FOV                 = fov;
    stereoCam.nearClippingDistance = near;
    stereoCam.convergence         = conv;

    draw();
}

function init() {
    let canvas;
    try {
        canvas = document.getElementById("webglcanvas");
        gl = canvas.getContext("webgl2");
        if (!gl) throw "Browser does not support WebGL";
    } catch (e) {
        document.querySelector("#canvas-holder").innerHTML =
            "<p>Sorry, could not get a WebGL graphics context.</p>";
        return;
    }
    try {
        initGL();
    } catch (e) {
        document.querySelector("#canvas-holder").innerHTML =
            "<p>Sorry, could not initialize the WebGL graphics context: " + e + "</p>";
        return;
    }

    video = document.createElement('video');
    video.autoplay = true;

    navigator.mediaDevices.getUserMedia({ video: true })
        .then(function(stream) {
            video.srcObject = stream;
            let track = stream.getVideoTracks()[0];
            let settings = track.getSettings();

            video.oncanplay = function() {
                iTextureWebCam = CreateWebCamTexture(settings.width, settings.height);
            };
            video.onloadedmetadata = function() {
                video.play();
            };
        })
        .catch(function(err) {
            console.log(err.name + ": " + err.message);
        });

    setInterval(draw, 50);

    spaceball = new TrackballRotator(canvas, draw, 0);
    initSensor();
    draw();
}

function deg2rad(angle) {
    return angle * Math.PI / 180;
}