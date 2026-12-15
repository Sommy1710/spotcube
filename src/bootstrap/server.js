import cors from 'cors';
import compression from 'compression';
import helmet from 'helmet';
import logger from '../app/middleware/logger.middleware.js';
import { NotFoundError } from '../lib/error-definitions.js';
import errorMiddleware from '../app/middleware/error-middleware.js';
import config from '../config/app.config.js'
import { getSecondsFromNow } from '../lib/util.js';
import express from 'express';
import {createServer} from 'http';
import {authRouter} from '../modules/auth/api.js';
import { adminRouter } from '../modules/admin/admin.routes.js';
import {aboutSpotRouter} from "../modules/aboutSpot/aboutSpot.routes.js";
import { spotOwnerRouter } from '../modules/spotOwner/spotOwner.routes.js';
import {spotPostRouter} from '../modules/spotPost/spotPost.routes.js';
import {favouritesRouter} from '../modules/favourites/favourites.routes.js';
import { spotPostCommentRouter } from '../modules/spotPostComment/spotPostComment.routes.js';
import {postCommentRouter} from '../modules/postComment/postComment.routes.js';
import {postCommentLikeRouter} from '../modules/postCommentLike/postCommentLike.routes.js';
import {postCommentReplyRouter} from '../modules/postCommentReply/postCommentReply.routes.js';
import {postCommentReplyLikeRouter} from '../modules/postCommentReplyLike/postCommentReplyLike.routes.js';
import {spotCommentLikeRouter} from '../modules/spotPostCommentLike/spotPostCommentLike.routes.js';
import {spotCommentReplyRouter} from '../modules/spotcommentReply/spotCommentReply.routes.js';
import {spotCommentReplyLikeRouter} from '../modules/spotPostCommentReplyLike/spotPostCommentReplyLike.routes.js';
import {spotCoverRouter} from '../modules/spotCover/spotCover.routes.js';
import {searchRouter} from '../modules/search/search.routes.js';
import { incrementPostViewsRouter } from '../modules/postView/postView.routes.js';
import { incrementSpotPostViewsRouter } from '../modules/spotPostView/spotPostView.routes.js';
import {postRouter} from '../modules/post/post.routes.js'
import {notificationsRouter} from '../modules/notifications/notifications.routes.js';
import cookieParser  from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import swaggerSpec from '../docs/swagger.js';
import * as Sentry from '@sentry/node';
import {WebSocketServer, WebSocket} from "ws";
import {Server} from 'socket.io';




const app = express();
const server = createServer(app);

const wss = new WebSocketServer({
    server
});

export const connectedUsers = new Map();

wss.on('connection', (ws, req) => {
    console.log('websocket client connected');

    try {
        const cookies = req.headers.cookie;
        if (!cookies) {
            ws.close(1008, 'Authentication required.');
            return;
        }

        // find authentication cookie
        const authenticationCookie = cookies
        .split(';')
        .find(cookie => 
            cookie.trim().startsWith('authentication=')
        );
        if (!authenticationCookie) {
            ws.close(1008, 'authentication required.');
            return;
        }

        const token = authenticationCookie
        .split('=')[1];

        //verify jwt
        const decoded = jwt.verify(
            token,
            config.jwt.secret
        );

        const userId = decoded.id || decoded.userId;

        if (!userId) {
            ws.close(1008, 'invalid authentication token.');
            return
        }

        //store user connection
        connectedUsers.set(
            userId.toString(),
            ws
        );

        //store user id on socket
        ws.userId = userId.toString();

        console.log(
            `User ${ws.userId} connected to notifications`
        );

        // Tell frontend connection succeeded
        ws.send(
            JSON.stringify({
                type: 'connected',
                message: 'Notification WebSocket connected successfully.'
            })
        );
    } catch (error) {
        console.error(
            'Websocket authentication failed:',
            error.message
        );
        ws.close(
            1008,
            'authentication failed'
        );

        return;
    }

    ws.on('close', () => {

        if (ws.userId) {

            // Only remove this connection if it is
            // still the active connection for this user
            if (
                connectedUsers.get(ws.userId) === ws
            ) {

                connectedUsers.delete(ws.userId);
            }


            console.log(
                `User ${ws.userId} disconnected from notifications`
            );
        }

    });
    ws.on('error', (error) => {
        console.error(
            `WebSocket error for user ${ws.userId}:`,
            error
        );
    });
});

export const sendNotification = (
    userId,
    notification
) => {
    const userSocket = connectedUsers.get(
        userId.toString()
    );

    //user is not currently connected
    if (!userSocket) {
        return false;
    }

    // Socket is not open
    if (
        userSocket.readyState !== WebSocket.OPEN
    ) {
        return false;
    }


    userSocket.send(
        JSON.stringify({
            type: 'notification',
            data: notification
        })
    );


    return true;
}
//app.use(cors());
app.use(cors({
  origin: [
    'http://localhost:3000',
    'http://localhost:3001',
    'https://spotcube.vercel.app'
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(compression());
app.use(helmet());
app.use(express.json());
app.use(express.urlencoded({extended: true}));
app.use(logger());
app.use(cookieParser());
/*app.use(
    cookieParser({
        httpOnly: true,
        secure: config.environment === 'production',
        sameSite: 'strict',
        maxAge: getSecondsFromNow(config.jwt.expiration)
    })
)*/

app.get('/health', (req, res) => {
    res.status(200).json({
        success: true,
        message: 'server is running'
    });
})

//app.use('/api/email', emailRoutes);
app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);
app.use("/api/aboutSpot", aboutSpotRouter);
app.use('/api/spotOwner', spotOwnerRouter);
app.use('/api/spotPost', spotPostRouter);
app.use('/api/favourites', favouritesRouter);
app.use('/api/spotPostComment', spotPostCommentRouter);
app.use('/api/spotPostCommentLike', spotCommentLikeRouter);
app.use('/api/spotCommentReply', spotCommentReplyRouter);
app.use('/api/spotCommentReplyLike', spotCommentReplyLikeRouter);
app.use('/api/spotCover', spotCoverRouter);
app.use('/api/search', searchRouter);
app.use('/api/posts', postRouter);
app.use('/api/postComment', postCommentRouter);
app.use('/api/postCommentLike', postCommentLikeRouter);
app.use('/api/postCommentReply', postCommentReplyRouter);
app.use('/api/postCommentReplyLike', postCommentReplyLikeRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/spotPostView', incrementSpotPostViewsRouter);
app.use('/api/postView', incrementPostViewsRouter);
// Swagger
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

//app.use(Sentry.middleware.error);
app.use(
  express.json({
    strict: true,
    verify: (req, res, buf) => {
      if (!buf.length) {
        req.body = {};
      }
    },
  })
);


app.use((req, res, next) => {
    next(new NotFoundError(`the requested route ${req.originalUrl} does not exist on this server`));
});


app.use((req, res, next) => {
    next(new NotFoundError(`the requested route ${req.originalUrl} does  not exist on this server`));
});
app.use(errorMiddleware);

export {app, server};